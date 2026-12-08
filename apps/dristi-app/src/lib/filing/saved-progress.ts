"use client";

/**
 * A draft's progress as this browser saved it (`draft-progress.ts`), as React state, and
 * the one place it is written. Every tab showing the draft updates on a write. Screens use
 * `useDraftProgress`; the filing store uses this directly, since it is what that hook reads
 * the draft from.
 */

import * as React from "react";

import { useLocalStorageValue, writeLocalStorageValue } from "@/hooks/use-local-storage-value";

import {
  parseProgress,
  progressKey,
  progressOf,
  type DraftProgress,
  type ProgressSeed,
} from "./draft-progress";

/** The draft's progress: what is saved, else what `seed` (the draft itself) starts it at. */
export function useSavedProgress(draftId: string, seed: ProgressSeed | null): DraftProgress {
  const raw = useLocalStorageValue(progressKey(draftId));
  const lastStep = seed?.lastStep;
  const visited = seed?.visited;
  const dismissed = seed?.dismissed;
  return React.useMemo(
    () => progressOf({ lastStep, visited, dismissed }, parseProgress(raw)),
    [raw, lastStep, visited, dismissed],
  );
}

export function saveProgress(draftId: string, progress: DraftProgress): void {
  writeLocalStorageValue(progressKey(draftId), JSON.stringify(progress));
}
