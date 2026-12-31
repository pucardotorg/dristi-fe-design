"use client";

/**
 * Keep the draft caught up with its backend case (`applyCaseToDraft`), so every screen shows
 * what the case holds, including what was changed in another browser. `ready` once the
 * opening read is done, or once there is nothing to read; `failed` when the opening read
 * could not reach the case, with `retry` to read it again.
 *
 * The case is read:
 *
 *   - as the draft opens: every section;
 *   - as a step opens: that step's section (the filer has typed nothing there yet);
 *   - when the tab comes back into view, or its window gets focus again: every section, and
 *     the step on screen only if nothing was typed in it since the case was last read
 *     (its part still matches what that read gave it). A step typed in may hold typing not
 *     saved yet, so it waits until it is opened again. Leaving a step saves it, so the
 *     others have nothing unsaved. One return reads once: the tab and the window both
 *     say so at the same moment, and a read already on its way answers for both.
 *
 * The upload checklist is caught up every time: its own rules keep an upload still on its
 * way (`intakeFromCase`). Outside the filing steps (the scrutiny correction screen) only the
 * opening read runs.
 *
 * Nothing to read: a draft without a `caseId` (sample and batch drafts), a case not
 * created yet, or a backend that has no case reads yet. An opening read that fails
 * otherwise holds the draft back (`failed`): the browser keeps no documents of its own, so
 * opening on its copy would show an empty checklist. A later read that fails leaves the
 * draft as it was.
 *
 * A case out for e-signature also has its signing package read, so the Aadhaar signatures
 * show on every screen (preview, rail, dashboard) on any device, not only once Sign opens
 * (`applySigningPackage`). Other signing records are not read here yet.
 *
 * The cheque baselines are seeded from the same read, so the first edit after opening
 * only PATCHes the row it changed. The party and advocate steps still read the case before
 * their first save: that read is how they know which parties are already saved.
 */

import * as React from "react";
import { usePathname } from "next/navigation";

import { isApiError } from "@/lib/api";
import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";
import type { CaseRead } from "./data/cases-api";
import { applyCaseToDraft, sectionOf } from "./draft-case-read";
import { heldDocumentIds } from "./intake-read";
import { useProfile } from "./profile";
import {
  applySigningPackage,
  clearEarlierRound,
  markFiledFromCase,
  signsAgain,
  signsOnBackend,
} from "./signing-package";
import { stepFromPathname } from "./steps";
import { useFiling } from "./store";
import type { FilingDraft, SigningPackage, StepId } from "./types";
import { savedParticipantIds } from "./use-case-parties";
import { chequeEvidenceStateFor, seedChequeEvidenceState } from "./use-cheque-evidence";

const participantIdOf = (c: FilingDraft["complainants"][number]) => savedParticipantIds(c)[0];

type Sections = (step: StepId, draft: FilingDraft) => boolean;
const EVERY_SECTION: Sections = () => true;

/** Whether the draft has caught up, or its opening read failed and can be tried again. */
export type CaseCatchUpState = { ready: boolean; failed: boolean; retry: () => void };

export function useCaseCatchUp(
  standardAffidavit: (draft: FilingDraft) => string,
): CaseCatchUpState {
  const { draft, update, latest } = useFiling();
  const { profile, ready: profileReady } = useProfile();
  const caseId = draft.caseId;
  const step = stepFromPathname(usePathname());
  // The draft id this browser has caught up; a different draft reads its own case.
  const [doneFor, setDoneFor] = React.useState<string | null>(null);
  const ready = doneFor === caseId;
  // The opening read that failed, as `<caseId>#<attempt>`: trying again reads as opening.
  const [failedFor, setFailedFor] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const failed = !ready && !!caseId && failedFor === `${caseId}#${attempt}`;
  const retry = React.useCallback(() => setAttempt((n) => n + 1), []);

  // Each step's part as the case last gave it, to tell whether the filer has typed there.
  const lastRead = React.useRef(new Map<StepId, string | null>());
  const standardRef = React.useRef(standardAffidavit);
  React.useEffect(() => {
    standardRef.current = standardAffidavit;
  });

  /**
   * Read the case and catch `sections` up with it. Resolves `false` when the case could not
   * be read for a reason worth trying again, else `true` (done, or nothing to read).
   */
  const catchUp = React.useCallback(
    async (id: string, sections: Sections, signal: AbortSignal): Promise<boolean> => {
      const cases = getCaseFilingRepository();
      // The signatures are extra: a package that can't be read (`undefined`) leaves the
      // draft's marks as they are, and the Sign step reads it again. `null` is a real answer:
      // the case has no package. A case still being drafted has none, so it is not asked
      // for (the backend would answer 404 every time). A case being signed again is asked
      // for even if this browser still shows it filed: the package says what is left.
      const signingPackage = async (read: CaseRead): Promise<SigningPackage | null | undefined> => {
        if (read.status === "DRAFT_IN_PROGRESS") return undefined;
        if (!signsOnBackend(latest()) && !signsAgain(read)) return undefined;
        try {
          return await cases.getSigningPackage(id, signal);
        } catch {
          return undefined;
        }
      };
      const heldAtRead = heldDocumentIds(latest().intake);
      try {
        const [read, documents] = await Promise.all([
          cases.getCase(id),
          cases.listDocuments(id, signal),
        ]);
        const pkg = await signingPackage(read);
        if (signal.aborted) return true;
        // The steps caught up from this read, to remember what it gave them.
        const caught = new Set<StepId>();
        const context = {
          profile,
          standardAffidavit: standardRef.current,
          participantIdOf,
          heldAtRead,
          sections: (step: StepId, d: FilingDraft) => {
            const on = sections(step, d);
            if (on) caught.add(step);
            return on;
          },
        };
        const at = new Date().toISOString();
        // Signatures after the case: a signer's slot is found by the participant ids the
        // case read gives the parties.
        const apply = (d: FilingDraft) => {
          // Returned by scrutiny and corrected: the earlier round's signatures and payment
          // no longer count, so Sign asks for them again. Only on a package read that
          // answered: a failed one says nothing about this round.
          if (signsAgain(read) && pkg !== undefined) clearEarlierRound(d, pkg);
          applyCaseToDraft(d, read, documents, context);
          if (pkg) applySigningPackage(d, pkg, at);
          // Filed by the backend without a payment here (nothing more was due after a
          // correction, or it was paid in another browser): Sign shows done.
          markFiledFromCase(d, read);
        };
        const current = latest();
        const caughtUp = structuredClone(current);
        apply(caughtUp);
        if (caught.has("cheque"))
          seedChequeEvidenceState(caughtUp, read, chequeEvidenceStateFor(id));
        for (const step of caught) lastRead.current.set(step, sectionOf(caughtUp, step));
        // Write only when the case adds something, so reading a draft that is already
        // current does not save it again.
        if (JSON.stringify(caughtUp) !== JSON.stringify(current)) update(apply);
        return true;
      } catch (error) {
        if (signal.aborted || isNotIntegratedError(error)) return true;
        if (isApiError(error) && (error.kind === "aborted" || error.status === 404)) return true;
        console.warn("[filing] couldn't read the draft from its case", error);
        return false;
      }
    },
    [profile, update, latest],
  );

  // Another case's sections say nothing about this one's.
  React.useEffect(() => {
    lastRead.current.clear();
  }, [caseId]);

  // As the draft opens: every section. A read that fails holds the draft back: the browser
  // keeps no documents, so opening anyway would show the case's documents as missing.
  React.useEffect(() => {
    if (!caseId || !profileReady) return;
    const controller = new AbortController();
    void catchUp(caseId, EVERY_SECTION, controller.signal).then((read) => {
      if (controller.signal.aborted) return;
      if (read) setDoneFor(caseId);
      else setFailedFor(`${caseId}#${attempt}`);
    });
    return () => controller.abort();
  }, [caseId, profileReady, catchUp, attempt]);

  // As a step opens: that step. The opening read already covered the first one.
  const openedOnce = React.useRef(false);
  React.useEffect(() => {
    if (!caseId || !ready || !step) return;
    if (!openedOnce.current) {
      openedOnce.current = true;
      return;
    }
    const controller = new AbortController();
    void catchUp(caseId, (s) => s === step, controller.signal);
    return () => controller.abort();
  }, [caseId, ready, step, catchUp]);

  // Back to the tab or window: every section, and the one on screen if not typed in.
  React.useEffect(() => {
    if (!caseId || !ready || !step) return;
    let controller: AbortController | null = null;
    // Coming back to a tab fires both events below at once. A read already on its way
    // started a moment ago, so its answer is as fresh as a second one would be: the second
    // event is skipped rather than cancelling the first, whose case read has already gone
    // out and would reach the backend anyway. Nothing is held back: the next return after
    // this read settles reads again, so a co-signer's signature still shows straight away.
    let reading = false;
    const reread = () => {
      if (document.visibilityState !== "visible" || reading) return;
      reading = true;
      controller = new AbortController();
      // The step on screen too, unless typed in since the last read: checked against the
      // draft as it is when the change is written, so typing begun during the read wins.
      const untouched = (s: StepId, d: FilingDraft) =>
        lastRead.current.has(s) && lastRead.current.get(s) === sectionOf(d, s);
      void catchUp(caseId, (s, d) => s !== step || untouched(s, d), controller.signal).finally(
        () => {
          reading = false;
        },
      );
    };
    // Back to this tab, or to this window from another one beside it (both stay visible, so
    // only focus says so).
    document.addEventListener("visibilitychange", reread);
    window.addEventListener("focus", reread);
    return () => {
      document.removeEventListener("visibilitychange", reread);
      window.removeEventListener("focus", reread);
      controller?.abort();
    };
  }, [caseId, ready, step, catchUp]);

  return { ready: !caseId || ready, failed, retry };
}
