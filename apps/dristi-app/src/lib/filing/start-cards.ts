/**
 * The start screen's cards: the filing's documents, one card per record, as main's upload
 * screen grouped them (owner, 2026-12-03). Each cheque and its memo, each notice and its
 * proofs, then the case's own papers (the proof of debt and any other document added to
 * the case), then each complainant's. Same rows as the Documents step, in the same order;
 * only the grouping is finer, because this is where records are set up.
 */

import type { ChecklistGroup, ChecklistItem } from "./document-checklist";

export type StartCard =
  | { kind: "cheque" | "notice"; record: number; items: ChecklistItem[] }
  /** The case's own papers; `groupId` is the list group its other documents join. */
  | { kind: "case"; groupId: string; items: ChecklistItem[] }
  | { kind: "complainant"; record: number; groupId: string; items: ChecklistItem[] };

/** The cards in print order. A kind with several records numbers them from 0. */
export function startCards(groups: ChecklistGroup[]): StartCard[] {
  const cheques = new Map<number, ChecklistItem[]>();
  const notices = new Map<number, ChecklistItem[]>();
  const cases: StartCard[] = [];
  const complainants: StartCard[] = [];

  for (const group of groups) {
    if (group.kind === "complainant") {
      complainants.push({
        kind: "complainant",
        record: group.record ?? complainants.length,
        groupId: group.id,
        items: group.items,
      });
      continue;
    }
    const rest: ChecklistItem[] = [];
    for (const item of group.items) {
      const into =
        item.record === undefined
          ? null
          : item.step === "cheque"
            ? cheques
            : item.step === "demand-notice"
              ? notices
              : null;
      if (!into || item.record === undefined) {
        rest.push(item);
        continue;
      }
      into.set(item.record, [...(into.get(item.record) ?? []), item]);
    }
    cases.push({ kind: "case", groupId: group.id, items: rest });
  }

  const byRecord = (kind: "cheque" | "notice", map: Map<number, ChecklistItem[]>): StartCard[] =>
    [...map.entries()]
      .sort(([a], [b]) => a - b)
      .map(([record, items]) => ({ kind, record, items }));

  return [
    ...byRecord("cheque", cheques),
    ...byRecord("notice", notices),
    ...cases,
    ...complainants,
  ];
}
