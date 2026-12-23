/**
 * The order items that give, change and remove exhibit and witness numbers (the
 * catalogue's #28 to #31; evidence-marking.md).
 *
 * An item holds only what the drafter chose: the documents in their order, the party, the
 * series. What it does to the case is `lib/cases/numbering.ts`, once the order is
 * triggered. Until then those documents and people are **held** by the order: no other
 * order can mark or change them, or two orders would each promise one document a number.
 *
 * Pure, so the rules are tested under node.
 */

import {
  changesOffered,
  exhibitSequencesNow,
  exhibitsThrough,
  sequenceOfNumber,
  witnessSequences,
  type CaseNumbering,
  type NumberChange,
  type NumberingResult,
  type NumberingStep,
} from "@/lib/cases/numbering";
import type { ExhibitSeries } from "@/lib/cases/case-file-format";
import type { CaseFileCategory } from "@/lib/cases/types";
import type { CourtId } from "@/lib/court/profiles";

import type { ComposerBlock, ItemBlock } from "./order-composer";
import type { OrderTemplateId } from "./order-templates";

export type NumberingDocument = { id: string; name: string; category: CaseFileCategory };
export type NumberingParty = { id: string; name: string; role: string };

/** A document, person or witness's series an order not yet triggered has an item on. */
export type NumberingHold = {
  subject: "document" | "party" | "sequence";
  id: string;
  orderKey: string;
  itemId: string;
};

/** What the numbering items are filled against: one case's documents, people and numbers. */
export type NumberingContext = {
  court: CourtId;
  /** Absent until read, or where the backend does not answer it yet. */
  numbering?: CaseNumbering;
  notConnected?: boolean;
  /** Every document whose category can be marked (case-file §1.2), in the case's order. */
  documents: readonly NumberingDocument[];
  parties: readonly NumberingParty[];
  holds: readonly NumberingHold[];
  /** What this order did, item by item, once it is triggered. */
  results?: Readonly<Record<string, readonly NumberingResult[]>>;
};

const NUMBERING_ITEMS: ReadonlySet<OrderTemplateId> = new Set([
  "mark-evidence",
  "change-exhibit",
  "mark-witness",
  "change-witness",
]);

export function isNumberingItem(type: OrderTemplateId): boolean {
  return NUMBERING_ITEMS.has(type);
}

/** A documents field's answer is its ids in order. Case file ids never hold a comma. */
export function documentIds(value: string | undefined): string[] {
  return value ? value.split(",").filter(Boolean) : [];
}

export function documentsValue(ids: readonly string[]): string {
  return ids.join(",");
}

function numberingItems(blocks: readonly ComposerBlock[]): ItemBlock[] {
  return blocks.filter(
    (block): block is ItemBlock => block.kind === "item" && isNumberingItem(block.type),
  );
}

/** What the order asks for when it is triggered, item by item (`ITM-08`). */
export function numberingSteps(blocks: readonly ComposerBlock[]): NumberingStep[] {
  return numberingItems(blocks).flatMap((block): NumberingStep[] => {
    const { documents, document, party, sequence, change } = block.values;
    const itemId = block.id;
    switch (block.type) {
      case "mark-evidence":
        return [{ kind: "mark-evidence", itemId, documentIds: documentIds(documents), sequence }];
      case "change-exhibit":
        return change === "unmark"
          ? [{ kind: "unmark-exhibit", itemId, documentId: document }]
          : [{ kind: "renumber-exhibit", itemId, documentId: document, sequence }];
      case "mark-witness":
        return [{ kind: "mark-witness", itemId, partyId: party, sequence }];
      case "change-witness":
        return change === "unmark"
          ? [{ kind: "unmark-witness", itemId, partyId: party }]
          : [{ kind: "renumber-witness", itemId, partyId: party, sequence }];
      default:
        return [];
    }
  });
}

/** The documents an order marks, unmarks or renumbers: linked to it by that (`EVM-16`). */
export function numberedDocuments(blocks: readonly ComposerBlock[]): string[] {
  return [
    ...new Set(
      numberingItems(blocks).flatMap((block) =>
        block.type === "mark-evidence"
          ? documentIds(block.values.documents)
          : block.type === "change-exhibit" && block.values.document
            ? [block.values.document]
            : [],
      ),
    ),
  ];
}

/** Everything the case's orders not yet triggered have an item on. */
export function numberingHolds(
  orders: readonly { key: string; blocks: readonly ComposerBlock[] }[],
): NumberingHold[] {
  return orders.flatMap(({ key: orderKey, blocks }) =>
    numberingItems(blocks).flatMap((block) => {
      const of = (subject: NumberingHold["subject"], id: string | undefined): NumberingHold[] =>
        id ? [{ subject, id, orderKey, itemId: block.id }] : [];
      const { documents, document, party, sequence } = block.values;
      if (block.type === "mark-witness" || block.type === "change-witness") {
        return of("party", party);
      }
      return [
        ...documentIds(documents).flatMap((id) => of("document", id)),
        ...of("document", document),
        ...of("sequence", sequence),
      ];
    }),
  );
}

/** The other item holding this, if any. An item never stands in its own way. */
export function heldElsewhere(
  context: Pick<NumberingContext, "holds">,
  subject: NumberingHold["subject"],
  id: string,
  itemId?: string,
): NumberingHold | undefined {
  return context.holds.find(
    (hold) => hold.subject === subject && hold.id === id && hold.itemId !== itemId,
  );
}

/** Documents this item can add: markable, without a number, in no other item. */
export function documentsToMark(context: NumberingContext, itemId?: string): NumberingDocument[] {
  return context.documents.filter(
    (document) =>
      !context.numbering?.exhibits[document.id] &&
      !heldElsewhere(context, "document", document.id, itemId),
  );
}

export type ExhibitOption = NumberingDocument & { number: string; held: boolean };

/** Documents with an exhibit number, by the state's own order of series and then by number. */
export function markedDocuments(context: NumberingContext, itemId?: string): ExhibitOption[] {
  const exhibits = context.numbering?.exhibits ?? {};
  const series = context.numbering
    ? exhibitSequencesNow(context.court, context.numbering).map((entry) => entry.id)
    : [];
  const place = (number: string) => {
    const index = series.indexOf(sequenceOfNumber(number));
    return index < 0 ? series.length : index;
  };
  return context.documents
    .filter((document) => exhibits[document.id])
    .map((document) => ({
      ...document,
      number: exhibits[document.id],
      held: Boolean(heldElsewhere(context, "document", document.id, itemId)),
    }))
    .sort(
      (a, b) =>
        place(a.number) - place(b.number) ||
        a.number.localeCompare(b.number, "en", { numeric: true }),
    );
}

export type PartyOption = NumberingParty & {
  number?: string;
  /** Why this person cannot be chosen: another order has them, or exhibits stand on their number. */
  blocked?: "held" | "exhibits";
};

/** The people an item can be on: without a witness number for #30, with one for #31. */
export function partyOptions(
  context: NumberingContext,
  numbered: boolean,
  itemId?: string,
): PartyOption[] {
  const { numbering } = context;
  return context.parties.flatMap((party): PartyOption[] => {
    const number = numbering?.witnesses[party.id];
    if (Boolean(number) !== numbered) return [];
    const held = heldElsewhere(context, "party", party.id, itemId);
    const built =
      number !== undefined &&
      numbering !== undefined &&
      (exhibitsThrough(numbering, number).length > 0 ||
        Boolean(heldElsewhere(context, "sequence", number, itemId)));
    return [{ ...party, number, blocked: held ? "held" : built ? "exhibits" : undefined }];
  });
}

/**
 * The exhibit series an item can use. A renumbered document leaves its own out, since it
 * moves to another (`EVM-13`), and a witness's series waits while an order is changing
 * that witness's number.
 */
export function exhibitSeriesFor(context: NumberingContext, documentId?: string): ExhibitSeries[] {
  const { numbering, court } = context;
  if (!numbering) return [];
  const own = documentId ? numbering.exhibits[documentId] : undefined;
  const witnessChanging = (witness: string) =>
    context.parties.some(
      (party) =>
        numbering.witnesses[party.id] === witness && heldElsewhere(context, "party", party.id),
    );
  return exhibitSequencesNow(court, numbering).filter(
    (series) =>
      (!own || sequenceOfNumber(own) !== series.id) &&
      !(series.witness && witnessChanging(series.witness)),
  );
}

export function witnessSeriesFor(context: NumberingContext, partyId?: string): string[] {
  const own = partyId ? context.numbering?.witnesses[partyId] : undefined;
  return witnessSequences(context.court).filter(
    (sequence) => !own || sequenceOfNumber(own) !== sequence,
  );
}

/** Unmark and Renumber, as far as the state and its series allow. */
export function numberChanges(
  context: NumberingContext,
  type: OrderTemplateId,
  subjectId?: string,
): readonly NumberChange[] {
  return type === "change-exhibit"
    ? changesOffered(
        context.court,
        "exhibits",
        /* Before a document is chosen, one series is always its own. */
        exhibitSeriesFor(context, subjectId).length - (subjectId ? 0 : 1),
      )
    : changesOffered(
        context.court,
        "witnesses",
        witnessSeriesFor(context, subjectId).length - (subjectId ? 0 : 1),
      );
}

/** Answers with only one possibility, given when the item is added. */
export function numberingDefaults(
  type: OrderTemplateId,
  context: NumberingContext,
): Record<string, string> {
  if (type === "mark-evidence") {
    const series = exhibitSeriesFor(context);
    return series.length === 1 ? { sequence: series[0].id } : {};
  }
  if (type === "mark-witness") {
    const series = witnessSeriesFor(context);
    return series.length === 1 ? { sequence: series[0] } : {};
  }
  if (type === "change-exhibit" || type === "change-witness") {
    const changes = numberChanges(context, type);
    return changes.length === 1 ? { change: changes[0] } : {};
  }
  return {};
}

/** Why a numbering item cannot be added now (`ITM-03`), or `null` when it can. */
export function numberingReason(
  type: OrderTemplateId,
  context: NumberingContext | undefined,
):
  | "orderNumbering_notConnectedYet"
  | "orderNumbering_couldNotRead"
  | "orderNumbering_nothingToMark"
  | "orderNumbering_noDocumentMarked"
  | "orderNumbering_noPartyToMark"
  | "orderNumbering_noPartyMarked"
  | "orderNumbering_notOffered"
  | null {
  if (!isNumberingItem(type)) return null;
  if (context?.notConnected) return "orderNumbering_notConnectedYet";
  if (!context?.numbering) return "orderNumbering_couldNotRead";
  switch (type) {
    case "mark-evidence":
      return documentsToMark(context).length === 0 ? "orderNumbering_nothingToMark" : null;
    case "mark-witness":
      return partyOptions(context, false).every((party) => party.blocked)
        ? "orderNumbering_noPartyToMark"
        : null;
    case "change-exhibit":
      if (markedDocuments(context).length === 0) return "orderNumbering_noDocumentMarked";
      return numberChanges(context, type).length === 0 ? "orderNumbering_notOffered" : null;
    case "change-witness":
      if (partyOptions(context, true).length === 0) return "orderNumbering_noPartyMarked";
      return numberChanges(context, type).length === 0 ? "orderNumbering_notOffered" : null;
    default:
      return null;
  }
}
