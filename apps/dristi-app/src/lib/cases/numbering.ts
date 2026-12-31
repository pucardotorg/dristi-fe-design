/**
 * Exhibit and witness numbers on one case (evidence-marking.md v2.21).
 *
 * Both are given only by an order: its items name the documents or the party and the
 * sequence, and the numbers are allotted when the order is triggered (EVM-03, EVM-21).
 * `applyNumbering` is that moment. Nobody types a number (EVM-07), and one once given is
 * never given again on the case, even after the document is unmarked (EVM-11).
 *
 * Pure: where the numbers are kept is the cases repository's (`getNumbering`), and which
 * sequences a state has is set here and in `case-file-format.ts` (§6).
 */

import type { CourtId } from "@/lib/court/profiles";

import { exhibitSeries, nextExhibitNumbers, type ExhibitSeries } from "./case-file-format";

/** One act of an order on the case's numbers. `itemId` is the order item that asks for it. */
export type NumberingStep =
  | { kind: "mark-evidence"; itemId: string; documentIds: readonly string[]; sequence: string }
  | { kind: "unmark-exhibit"; itemId: string; documentId: string }
  | { kind: "renumber-exhibit"; itemId: string; documentId: string; sequence: string }
  | { kind: "mark-witness"; itemId: string; partyId: string; sequence: string }
  | { kind: "unmark-witness"; itemId: string; partyId: string }
  | { kind: "renumber-witness"; itemId: string; partyId: string; sequence: string };

/** What an order item did: the number given, and the one it replaced or removed. */
export type NumberingResult = { subjectId: string; number?: string; was?: string };

export type CaseNumbering = {
  /** Case file document id → its exhibit number now. */
  exhibits: Readonly<Record<string, string>>;
  /** Party or witness id → their witness number now. */
  witnesses: Readonly<Record<string, string>>;
  /** Every number ever given on the case, those since removed included (EVM-11). */
  given: readonly string[];
  /** What each triggered order did, by order key and then by order item. */
  orders: Readonly<Record<string, Readonly<Record<string, readonly NumberingResult[]>>>>;
};

/** evidence-marking.md §6: each state's witness-number sequences. */
const WITNESS_SEQUENCES: Record<CourtId, readonly string[]> = {
  kerala: ["PW", "DW", "CW"],
  gujarat: ["W"],
  "punjab-haryana": ["CW", "DW"],
};

export function witnessSequences(court: CourtId): readonly string[] {
  return WITNESS_SEQUENCES[court];
}

export type NumberChange = "unmark" | "renumber";

/** EVM-27: the changes a state offers. Every state offers both today. */
const CHANGES_OFFERED: Record<
  CourtId,
  { exhibits: readonly NumberChange[]; witnesses: readonly NumberChange[] }
> = {
  kerala: { exhibits: ["unmark", "renumber"], witnesses: ["unmark", "renumber"] },
  gujarat: { exhibits: ["unmark", "renumber"], witnesses: ["unmark", "renumber"] },
  "punjab-haryana": { exhibits: ["unmark", "renumber"], witnesses: ["unmark", "renumber"] },
};

/**
 * The changes that can be made to a number. Renumbering moves it to another sequence, so
 * it needs one to move to: Gujarat has a single sequence, and offers only unmarking.
 */
export function changesOffered(
  court: CourtId,
  of: "exhibits" | "witnesses",
  otherSequences: number,
): readonly NumberChange[] {
  return CHANGES_OFFERED[court][of].filter((change) => change !== "renumber" || otherSequences > 0);
}

/** The witness number an exhibit number is built on: CW1 for CW1/2 (EVM-10). */
export function witnessOfExhibit(number: string): string | undefined {
  return /^([A-Z]+\d+)\/\d+$/.exec(number)?.[1];
}

/** The sequence a number belongs to: Ext.P for Ext.P3, CW1 for CW1/2, PW for PW2. */
export function sequenceOfNumber(number: string): string {
  return witnessOfExhibit(number) ?? number.replace(/\d+$/, "");
}

/** The documents whose exhibit number is built on this witness number (EVM-24). */
export function exhibitsThrough(numbering: CaseNumbering, witness: string): string[] {
  return Object.keys(numbering.exhibits).filter(
    (id) => witnessOfExhibit(numbering.exhibits[id]) === witness,
  );
}

/** The exhibit sequences on offer now: a witness's own only once they have a number (EVM-23). */
export function exhibitSequencesNow(court: CourtId, numbering: CaseNumbering): ExhibitSeries[] {
  return exhibitSeries(court, Object.values(numbering.witnesses).sort(byNumber));
}

function byNumber(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}

/** The next witness number in a sequence, after the highest ever given in it. */
export function nextWitnessNumber(given: readonly string[], sequence: string): string {
  const own = new RegExp(`^${sequence}(\\d+)$`);
  const highest = given.reduce(
    (max, number) => Math.max(max, Number(own.exec(number)?.[1] ?? 0)),
    0,
  );
  return `${sequence}${highest + 1}`;
}

/**
 * The case's numbers once an order is triggered: its steps in the order they stand in it
 * (`ITM-08`). An order counts once, so applying it again changes nothing. A step the case
 * no longer allows, such as marking a document that has a number by now, does nothing.
 */
export function applyNumbering(
  court: CourtId,
  numbering: CaseNumbering,
  orderKey: string,
  steps: readonly NumberingStep[],
): CaseNumbering {
  if (numbering.orders[orderKey]) return numbering;
  const exhibits = { ...numbering.exhibits };
  const witnesses = { ...numbering.witnesses };
  const given = [...numbering.given];
  const results: Record<string, readonly NumberingResult[]> = {};
  const now = (): CaseNumbering => ({ ...numbering, exhibits, witnesses, given });

  function giveExhibits(ids: readonly string[], sequence: string): string[] | null {
    const series = exhibitSequencesNow(court, now()).find((entry) => entry.id === sequence);
    if (!series) return null;
    const numbers = nextExhibitNumbers(given, series, ids.length);
    ids.forEach((id, index) => (exhibits[id] = numbers[index]));
    given.push(...numbers);
    return numbers;
  }
  function giveWitness(id: string, sequence: string): string | null {
    if (!witnessSequences(court).includes(sequence)) return null;
    const number = nextWitnessNumber(given, sequence);
    witnesses[id] = number;
    given.push(number);
    return number;
  }

  for (const step of steps) {
    switch (step.kind) {
      case "mark-evidence": {
        const ids = [...new Set(step.documentIds)].filter((id) => !exhibits[id]);
        const numbers = giveExhibits(ids, step.sequence);
        if (numbers) {
          results[step.itemId] = ids.map((subjectId, index) => ({
            subjectId,
            number: numbers[index],
          }));
        }
        break;
      }
      case "unmark-exhibit":
      case "renumber-exhibit": {
        const was = exhibits[step.documentId];
        if (!was) break;
        if (step.kind === "unmark-exhibit") {
          delete exhibits[step.documentId];
          results[step.itemId] = [{ subjectId: step.documentId, was }];
          break;
        }
        if (sequenceOfNumber(was) === step.sequence) break;
        const numbers = giveExhibits([step.documentId], step.sequence);
        if (numbers) {
          results[step.itemId] = [{ subjectId: step.documentId, number: numbers[0], was }];
        }
        break;
      }
      case "mark-witness": {
        if (witnesses[step.partyId]) break;
        const number = giveWitness(step.partyId, step.sequence);
        if (number) results[step.itemId] = [{ subjectId: step.partyId, number }];
        break;
      }
      case "unmark-witness":
      case "renumber-witness": {
        const was = witnesses[step.partyId];
        if (!was || exhibitsThrough(now(), was).length > 0) break;
        if (step.kind === "unmark-witness") {
          delete witnesses[step.partyId];
          results[step.itemId] = [{ subjectId: step.partyId, was }];
          break;
        }
        if (sequenceOfNumber(was) === step.sequence) break;
        const number = giveWitness(step.partyId, step.sequence);
        if (number) results[step.itemId] = [{ subjectId: step.partyId, number, was }];
        break;
      }
    }
  }
  return { exhibits, witnesses, given, orders: { ...numbering.orders, [orderKey]: results } };
}

/** A case nobody has numbered anything on, or one that opens with numbers already given. */
export function openingNumbering(
  exhibits: Readonly<Record<string, string>>,
  witnesses: Readonly<Record<string, string>>,
): CaseNumbering {
  return {
    exhibits: { ...exhibits },
    witnesses: { ...witnesses },
    given: [...Object.values(exhibits), ...Object.values(witnesses)],
    orders: {},
  };
}

/**
 * Sample data only: the numbers the sample case's people opened with ("PW-1", side and
 * running number), in the state's own sequences. Gujarat has one sequence, so they run on
 * in it; Punjab & Haryana has none for the court's own witness.
 */
export function openingWitnessNumbers(
  court: CourtId,
  people: readonly { id: string; side: string; numberIndex?: number }[],
): Record<string, string> {
  const numbers: Record<string, string> = {};
  let running = 0;
  for (const person of people) {
    if (person.numberIndex === undefined) continue;
    const prefix =
      court === "gujarat"
        ? "W"
        : person.side === "complainant"
          ? court === "kerala"
            ? "PW"
            : "CW"
          : person.side === "accused"
            ? "DW"
            : court === "kerala"
              ? "CW"
              : null;
    if (!prefix) continue;
    running += 1;
    numbers[person.id] = `${prefix}${court === "gujarat" ? running : person.numberIndex}`;
  }
  return numbers;
}
