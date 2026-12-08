/**
 * Where the filer is in a draft, kept apart from the draft itself: the step they were last
 * on, the steps they have opened and the notices they have dismissed. It only steers this
 * browser's view of the draft (where "Continue" resumes, which steps show their tick), so
 * it is a UI preference: localStorage, one key per draft, read and written through
 * `useDraftProgress`. Another device starts from the first step with no ticks and no
 * notices dismissed.
 *
 * The draft's own `lastStep`, `visited` and `dismissed` are deprecated: they are only the
 * starting point for a draft this browser has saved no progress for (a sample, a bulk
 * case, a draft saved before progress moved). Saved progress always wins.
 *
 * These are the pure parts; `use-draft-progress.ts` does the reading and writing.
 */

import { FILING_STEPS, WALK_ORDER } from "./steps";
import type { DismissedNotices, FilingDraft, StepId } from "./types";

export type DraftProgress = {
  lastStep: StepId;
  /** Absent on a draft from before opened steps were recorded (see `sectionOpened`). */
  visited?: StepId[];
  dismissed: DismissedNotices;
};

/** A draft as IndexedDB holds it: records saved while progress was split off lack it. */
export type StoredDraft = Omit<FilingDraft, keyof DraftProgress> & Partial<DraftProgress>;

/** Where a draft's progress can start from when none is saved: its deprecated fields. */
export type ProgressSeed = Partial<DraftProgress>;

export const PROGRESS_KEY_PREFIX = "dristi-filing-progress:";

export function progressKey(draftId: string): string {
  return `${PROGRESS_KEY_PREFIX}${draftId}`;
}

const NOTHING_DISMISSED: DismissedNotices = {
  advocateInfo: false,
  accusedAddress: false,
};

/**
 * The draft's progress. Saved progress wins; a draft with none starts from what it carries
 * itself, and one with neither opens on the first step with nothing dismissed.
 */
export function progressOf(seed: ProgressSeed, saved: DraftProgress | null): DraftProgress {
  const progress: DraftProgress = {
    lastStep: saved?.lastStep ?? seed.lastStep ?? WALK_ORDER[0],
    dismissed: { ...NOTHING_DISMISSED, ...seed.dismissed, ...saved?.dismissed },
  };
  const visited = saved?.visited ?? seed.visited;
  if (visited) progress.visited = visited;
  return progress;
}

/**
 * Whether the person has opened this step. Progress from before opened steps were
 * recorded is read as walked in order up to where it was left.
 */
export function sectionOpened(progress: DraftProgress, step: StepId): boolean {
  if (progress.visited) return progress.visited.includes(step);
  return WALK_ORDER.indexOf(step) <= WALK_ORDER.indexOf(progress.lastStep);
}

/** Progress after opening `step`: it is the step to resume at, and it counts as opened. */
export function openedStep(progress: DraftProgress, step: StepId): DraftProgress {
  // Progress from before steps were recorded starts its record from what it had walked,
  // so moving on does not lose the steps before.
  const visited = progress.visited ?? WALK_ORDER.filter((s) => sectionOpened(progress, s));
  return {
    ...progress,
    lastStep: step,
    visited: visited.includes(step) ? visited : [...visited, step],
  };
}

/** Whether opening `step` changes nothing, so there is nothing to save. */
export function alreadyOpened(progress: DraftProgress, step: StepId): boolean {
  return progress.lastStep === step && !!progress.visited?.includes(step);
}

/** Progress with one notice dismissed. */
export function withDismissed(
  progress: DraftProgress,
  notice: keyof DismissedNotices,
): DraftProgress {
  return { ...progress, dismissed: { ...progress.dismissed, [notice]: true } };
}

const STEPS: StepId[] = ["upload", ...FILING_STEPS.map((step) => step.id)];

function isStep(value: unknown): value is StepId {
  return STEPS.some((step) => step === value);
}

/** Saved progress read back, or `null` when there is none or it cannot be read. */
export function parseProgress(raw: string | null): DraftProgress | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record: Record<string, unknown> = { ...value };
  if (!isStep(record.lastStep)) return null;
  const progress: DraftProgress = {
    lastStep: record.lastStep,
    dismissed: { ...NOTHING_DISMISSED },
  };
  if (Array.isArray(record.visited)) progress.visited = record.visited.filter(isStep);
  if (record.dismissed && typeof record.dismissed === "object") {
    const dismissed: Record<string, unknown> = { ...record.dismissed };
    progress.dismissed = {
      advocateInfo: dismissed.advocateInfo === true,
      accusedAddress: dismissed.accusedAddress === true,
    };
  }
  return progress;
}
