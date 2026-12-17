/**
 * How the dashboard's Needs you shows its lists: side by side as cards, or stacked as a
 * list (owner, 2026-12-17). The reader's own choice, kept in this browser as the court's
 * other demo settings are (`browser-record.ts`); cards until one is picked.
 */
import { restoreRecord, saveRecord, watchRecord } from "./browser-record";

export type NeedsLayout = "cards" | "list";

const KEY = "dristi:needs-layout";
const listeners = new Set<() => void>();
let cached: NeedsLayout | null = null;

/** The chosen layout; cards on the server and until one is chosen. */
export function needsLayout(): NeedsLayout {
  if (typeof window === "undefined") return "cards";
  if (cached === null) cached = restoreRecord<{ layout?: string }>(KEY, {}).layout === "list" ? "list" : "cards";
  return cached;
}

export function setNeedsLayout(layout: NeedsLayout): void {
  cached = layout;
  saveRecord(KEY, { layout });
  for (const listener of listeners) listener();
}

export function subscribeToNeedsLayout(listener: () => void): () => void {
  listeners.add(listener);
  watchRecord(KEY, () => {
    cached = null;
    for (const each of listeners) each();
  });
  return () => {
    listeners.delete(listener);
  };
}
