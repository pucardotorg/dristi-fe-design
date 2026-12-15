"use client";

/**
 * Keeps the advocates on the backend case, as representations of the complainants they
 * act for. The advocate step saves as it opens and closes (`useStepSync`).
 *
 * The backend names a client by their participant id, so an advocate is saved only once
 * the complainants they act for are on the case — the complainant step, which comes
 * first, saves them. An advocate found by hand rather than by the search has no backend
 * id and is not sent.
 *
 * Opening the step first reads the advocates from the case, so it shows the case's record
 * rather than this browser's (see `case-read.ts`).
 */

import * as React from "react";

import { advocateChanged, advocateClientIds, endAdvocate, saveAdvocate } from "./advocates";
import { advocatesFromCase } from "./case-read";
import { getCaseFilingRepository } from "./data";
import { caseFilingErrorMessage, isCaseNotYetSaved } from "./data/cases-api";
import { useFiling } from "./store";
import type { Advocate, Complainant, FilingDraft, SavedAdvocate } from "./types";
import { onBlurAutosave } from "./use-autosave";
import { savedParticipantIds } from "./use-case-parties";
import { useStepSync } from "./use-step-sync";

const NOT_SAVED_CLIENTS =
  "Finish Complainant details first: an advocate is added for complainants already on the case.";

type Saved = Required<Pick<SavedAdvocate, "savedAdvocateId" | "representations">>;

/** The last save of each advocate row, by row id (see `lastSaved` in use-case-parties). */
const lastSaved = new Map<string, Saved>();

function savedOf(advocate: Advocate): SavedAdvocate {
  return lastSaved.get(advocate.id) ?? advocate;
}

/** The complainant's participant on the case, which a representation names as the client. */
const participantIdOf = (c: Complainant) => savedParticipantIds(c)[0];

/**
 * Take a removed advocate off the backend case. A failure leaves them on the case. Without
 * a case (`caseId` unset) nothing was saved, so there is nothing to take off.
 */
export function removeAdvocateFromCase(caseId: string | undefined, advocate: Advocate) {
  const saved = savedOf(advocate);
  lastSaved.delete(advocate.id);
  if (!caseId) return;
  endAdvocate(getCaseFilingRepository(), caseId, saved).catch((error) => {
    console.warn("[filing] couldn't remove an advocate from the case", advocate.id, error);
  });
}

type Update = (recipe: (draft: FilingDraft) => void) => void;

/**
 * Bring every advocate row's representations on the case in line with the form. Run by
 * the advocate step, and by the complainant step when a complainant it saved was added
 * again under a new participant id, since the backend ended that complainant's advocates.
 */
export async function syncAdvocates(
  latest: () => FilingDraft,
  caseId: string,
  update: Update,
  fromCase: ReadonlySet<string> = new Set(),
) {
  const record = (id: string, patch: (advocate: SavedAdvocate) => void) =>
    update((d) => {
      const advocate = d.advocates.find((a) => a.id === id);
      if (advocate) patch(advocate);
    });

  const d = latest();
  for (const advocate of d.advocates) {
    // Just read from the case: there is nothing of it to send.
    if (fromCase.has(advocate.id)) continue;
    const saved = savedOf(advocate);
    const held = Object.keys(saved.representations ?? {}).length > 0;
    // A save the draft has not caught up with (its step closed first) is written now.
    if (
      saved !== advocate &&
      JSON.stringify(saved.representations) !== JSON.stringify(advocate.representations ?? {})
    ) {
      record(advocate.id, (a) => {
        a.savedAdvocateId = saved.savedAdvocateId;
        a.representations = saved.representations;
      });
    }

    // Cleared, or not found through the search: whatever it held comes off the case.
    if (!advocate.advocateId) {
      if (held) {
        lastSaved.set(advocate.id, { savedAdvocateId: "", representations: {} });
        await endAdvocate(getCaseFilingRepository(), caseId, saved).catch(() => undefined);
      }
      if (held || advocate.syncError) {
        record(advocate.id, (a) => {
          a.savedAdvocateId = undefined;
          a.representations = {};
          a.syncError = undefined;
        });
      }
      continue;
    }

    const clientIds = advocateClientIds(advocate, d.complainants, participantIdOf);
    if (clientIds.length === 0) continue;
    if (clientIds.some((id) => !id)) {
      if (advocate.syncError !== NOT_SAVED_CLIENTS) {
        record(advocate.id, (a) => (a.syncError = NOT_SAVED_CLIENTS));
      }
      continue;
    }
    const ids = clientIds as string[];
    if (!advocate.syncError && !advocateChanged(advocate.advocateId, ids, saved)) continue;

    const result = await saveAdvocate(
      getCaseFilingRepository(),
      caseId,
      advocate.advocateId,
      ids,
      saved,
    );
    lastSaved.set(advocate.id, {
      savedAdvocateId: result.savedAdvocateId,
      representations: result.representations,
    });
    if (!latest().advocates.some((a) => a.id === advocate.id)) {
      removeAdvocateFromCase(caseId, advocate);
      continue;
    }
    record(advocate.id, (a) => {
      a.savedAdvocateId = result.savedAdvocateId;
      a.representations = result.representations;
      a.syncError = result.error ? caseFilingErrorMessage(result.error) : undefined;
    });
  }
}

/**
 * Read the case and put its advocates on the form (see `case-read.ts`). Returns the rows
 * whose copy was replaced, which the save that follows must not send back (see
 * `loadFromCase` in use-case-parties).
 */
async function loadFromCase(
  caseId: string,
  latest: () => FilingDraft,
  update: Update,
): Promise<Set<string>> {
  const read = await getCaseFilingRepository().getCase(caseId);
  const apply = (d: FilingDraft) => {
    for (const a of d.advocates) {
      const saved = lastSaved.get(a.id);
      if (saved) Object.assign(a, saved);
    }
    const result = advocatesFromCase(read, d.advocates, d.complainants, participantIdOf);
    d.advocates = result.parties;
    return result.replaced;
  };

  const snapshot = structuredClone(latest());
  const replaced = apply(snapshot);
  for (const a of snapshot.advocates) {
    lastSaved.set(a.id, {
      savedAdvocateId: a.savedAdvocateId ?? "",
      representations: a.representations ?? {},
    });
  }
  // Run again on the draft as it is when this lands, so a change made meanwhile is kept.
  update((d) => void apply(d));
  return new Set(replaced);
}

export function useCaseAdvocates(options?: {
  /** See `skipAutosave` on `useCaseParties`: set by a correction round. */
  skipAutosave?: boolean;
}) {
  const { draft, update } = useFiling();
  // Read from the case once per visit to the step, before its first save.
  const loaded = React.useRef(false);
  const skipAutosave = options?.skipAutosave ?? false;
  const sync = useStepSync("advocate", async (latest, caseId) => {
    if (skipAutosave) return;
    let fromCase = new Set<string>();
    if (!loaded.current) {
      try {
        fromCase = await loadFromCase(caseId, latest, update);
        loaded.current = true;
      } catch (error) {
        // A case not saved yet has nothing to read: treat it as an empty case
        // (nothing from it) and don't read again on the next save.
        if (isCaseNotYetSaved(error)) {
          loaded.current = true;
        } else {
          // The browser's copy is still there; the next save tries the case again.
          console.warn("[filing] couldn't read the advocates from the case", error);
        }
      }
    }
    await syncAdvocates(latest, caseId, update, fromCase);
  });
  const unsaved = draft.caseId ? draft.advocates.filter((a) => a.syncError) : [];
  // Leaving a field asks the per-record engine to run (one at a time, skip-unchanged).
  const autosaveProps = onBlurAutosave(() => void sync());
  return { unsaved, retryUnsaved: sync, autosaveProps };
}
