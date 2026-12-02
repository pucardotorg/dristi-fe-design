"use client";

/**
 * What a document slot can do, wherever it is shown: the Documents step and a section's
 * panel both act through here, on the same slot record (`document-checklist.ts`), so a
 * file added beside the Cheque form is the one the step lists.
 *
 * One file per slot, chosen or dropped on that slot only. A refused file (too large, the
 * wrong kind) is said on its row, never in a dialog, and nothing is stored.
 */

import * as React from "react";
import { useTranslations } from "next-intl";

import { uid } from "@/lib/filing/blank";
import type { ChecklistItem } from "@/lib/filing/document-checklist";
import { formatBytes } from "@/lib/filing/files";
import { findDocumentRow } from "@/lib/filing/selectors";
import { useFiling } from "@/lib/filing/store";
import { useCaseDocuments } from "@/lib/filing/use-case-documents";
import type { DroppedFiles } from "@/components/filing/upload/use-drop-target";
import {
  MAX_UPLOAD_BYTES,
  useFilePicker,
  type PickError,
} from "@/components/filing/use-file-picker";

/** The id a refusal is kept under while an "Other document" is still being named. */
export const NEW_OTHER = "new-other";

/** Why a file was not taken, said on the row it was meant for. */
export type SlotProblem = { kind: PickError; fileName: string; size: string };

export type DocumentSlots = {
  /** The hidden file input; render it once on the screen. */
  input: React.ReactNode;
  /** A polite live region for additions and removals; render it once. */
  live: React.ReactNode;
  choose: (item: ChecklistItem) => void;
  drop: (item: ChecklistItem, dropped: DroppedFiles) => void;
  retry: (item: ChecklistItem) => void;
  remove: (item: ChecklistItem) => void;
  setDigital: (item: ChecklistItem, digital: boolean) => void;
  rename: (item: ChecklistItem, name: string) => void;
  /**
   * An "Other document": its typed name first, then its file (DCM-13). `onAdded` runs once
   * a file is taken; a refused or cancelled pick adds nothing.
   */
  addOther: (name: string, onAdded?: () => void) => void;
  /** Why a file was refused, by item id (`NEW_OTHER` for an "Other document" being named). */
  problemOf: (id: string) => SlotProblem | null;
  /** The row asking "Remove …?", if any: one at a time. */
  confirming: string | null;
  setConfirming: (id: string | null) => void;
};

export function useDocumentSlots({
  otherGroup = "case",
}: {
  /** The list group a new "Other document" row is kept in. */
  otherGroup?: string;
} = {}): DocumentSlots {
  const t = useTranslations();
  const { update } = useFiling();
  const { attachFile, clearFile, discard, updateDetails, retry: resave } = useCaseDocuments();
  const { pick, input } = useFilePicker();
  const [problems, setProblems] = React.useState<Record<string, SlotProblem>>({});
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  const setProblem = React.useCallback((id: string, problem: SlotProblem | null) => {
    setProblems((all) => {
      const next = { ...all };
      if (problem) next[id] = problem;
      else delete next[id];
      return next;
    });
  }, []);

  const refuse = React.useCallback(
    (id: string, kind: PickError, file: File | undefined) =>
      setProblem(id, { kind, fileName: file?.name ?? "", size: formatBytes(file?.size ?? 0) }),
    [setProblem],
  );

  const take = React.useCallback(
    async (item: ChecklistItem, file: File) => {
      setProblem(item.id, null);
      setAnnouncement(t("documentSlots_fileAddedFor", { file: file.name, name: item.name }));
      const error = await attachFile(item.target, file);
      // Storing in this browser failed: nothing was kept, so say so on the row.
      if (error) setAnnouncement(error);
    },
    [attachFile, setProblem, t],
  );

  const choose = React.useCallback(
    (item: ChecklistItem) =>
      pick((file, error, refused) => {
        if (error) refuse(item.id, error, refused);
        else if (file) void take(item, file);
      }),
    [pick, refuse, take],
  );

  const drop = React.useCallback(
    (item: ChecklistItem, dropped: DroppedFiles) => {
      const [first] = dropped.files;
      if (!first) {
        const [bad] = dropped.refused;
        if (bad) refuse(item.id, bad.size > MAX_UPLOAD_BYTES ? "size" : "type", bad);
        return;
      }
      void take(item, first);
      // One file per slot: a drop of several uses the first, and says so.
      if (dropped.files.length + dropped.refused.length > 1) {
        setAnnouncement(t("documentSlots_onlyFirstFileUsed", { file: first.name }));
      }
    },
    [refuse, take, t],
  );

  const retry = React.useCallback(
    (item: ChecklistItem) =>
      resave([{ target: item.target, label: item.name, error: item.syncError ?? "" }]),
    [resave],
  );

  const remove = React.useCallback(
    (item: ChecklistItem) => {
      setConfirming(null);
      setProblem(item.id, null);
      setAnnouncement(t("documentSlots_removedFrom", { name: item.name }));
      if (!item.custom) {
        clearFile(item.target);
        return;
      }
      // An "Other document" goes with its file: the row was only ever the filer's.
      discard([item.target]);
      update((d) => {
        for (const group of d.documents) {
          const index = group.docs.findIndex((row) => row.id === item.rowId);
          if (index !== -1) group.docs.splice(index, 1);
        }
      });
    },
    [clearFile, discard, setProblem, t, update],
  );

  /** The tick is kept with the saved document, so a change is sent to the case too. */
  const setDigital = React.useCallback(
    (item: ChecklistItem, digital: boolean) => {
      if (!item.rowId) return;
      const rowId = item.rowId;
      update((d) => {
        const row = findDocumentRow(d.documents, rowId);
        if (row) row.digital = digital;
      });
      if (item.file) void updateDetails(item.target, { isDigital: digital });
    },
    [update, updateDetails],
  );

  /** The typed name prints, so a change is sent to the case too. */
  const rename = React.useCallback(
    (item: ChecklistItem, name: string) => {
      if (!item.rowId || name.trim() === item.name.trim()) return;
      const rowId = item.rowId;
      update((d) => {
        const row = findDocumentRow(d.documents, rowId);
        if (row) row.name = name.trim();
      });
      if (item.file) void updateDetails(item.target, { displayName: name.trim() });
    },
    [update, updateDetails],
  );

  const addOther = React.useCallback(
    (name: string, onAdded?: () => void) =>
      pick((file, error, refused) => {
        if (error) {
          refuse(NEW_OTHER, error, refused);
          return;
        }
        setProblem(NEW_OTHER, null);
        if (!file) return;
        const id = uid("doc");
        update((d) => {
          const group = d.documents.find((g) => g.id === otherGroup) ?? d.documents[0];
          group?.docs.push({
            id,
            name: name.trim(),
            required: false,
            file: null,
            quality: null,
            digital: false,
            custom: true,
          });
        });
        const item: ChecklistItem = {
          id,
          target: { kind: "row", id },
          rowId: id,
          name: name.trim(),
          required: false,
          file: null,
          syncing: false,
          quality: null,
          digital: false,
          custom: true,
        };
        onAdded?.();
        void take(item, file);
      }),
    [otherGroup, pick, refuse, setProblem, take, update],
  );

  const problemOf = React.useCallback((id: string) => problems[id] ?? null, [problems]);

  const live = (
    <p aria-live="polite" className="sr-only">
      {announcement}
    </p>
  );

  return {
    input,
    live,
    choose,
    drop,
    retry,
    remove,
    setDigital,
    rename,
    addOther,
    problemOf,
    confirming,
    setConfirming,
  };
}
