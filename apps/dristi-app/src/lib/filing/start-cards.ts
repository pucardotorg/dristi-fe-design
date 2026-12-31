/**
 * The start screen's cards: what main's upload screen offered, in its order (owner,
 * 2026-12-03). Each cheque and its memo, each notice and its proofs, each complainant's
 * papers, then the case's own (the proof of debt and any other document added to the
 * case). The rows and names are the Documents step's, so a paper reads the same wherever
 * it is met; but nothing has been asked yet, so every document a case may need is offered
 * (`offerAll`): the power of attorney, the PoA holder's ID card and the reply come as
 * optional rows, and stay listed once they hold a file.
 */

import { buildDocumentGroups } from "./blank";
import { documentChecklist, type ChecklistGroup, type ChecklistItem } from "./document-checklist";
import type { FilingDraft } from "./types";

/** Every document the start screen offers, in the list's groups. */
export function startChecklist(draft: FilingDraft): ChecklistGroup[] {
  return documentChecklist({
    intake: draft.intake,
    documents: buildDocumentGroups(draft, { offerAll: true }),
  });
}

export type StartCard =
  | { kind: "cheque" | "notice"; record: number; items: ChecklistItem[] }
  /** The case's own papers; `groupId` is the list group its other documents join. */
  | { kind: "case"; groupId: string; items: ChecklistItem[] }
  | { kind: "complainant"; record: number; groupId: string; items: ChecklistItem[] };

/** The cards in main's order. A kind with several records numbers them from 0. */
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
    ...complainants,
    // The case's own papers last, as main's "Supporting documents" were.
    ...cases,
  ];
}
