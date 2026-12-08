"use client";

/**
 * The open draft's progress (`draft-progress.ts`): the step to resume at, the steps opened
 * and the notices dismissed. Read it here, never from the draft's deprecated fields.
 * Opening a step is recorded by the filing store; screens only dismiss notices.
 */

import * as React from "react";

import { withDismissed, type DraftProgress } from "./draft-progress";
import { saveProgress, useSavedProgress } from "./saved-progress";
import { useFiling } from "./store";
import type { DismissedNotices } from "./types";

export function useDraftProgress(): {
  progress: DraftProgress;
  dismiss: (notice: keyof DismissedNotices) => void;
} {
  const { draft } = useFiling();
  const progress = useSavedProgress(draft.id, draft);
  const dismiss = React.useCallback(
    (notice: keyof DismissedNotices) => saveProgress(draft.id, withDismissed(progress, notice)),
    [draft.id, progress],
  );
  return { progress, dismiss };
}
