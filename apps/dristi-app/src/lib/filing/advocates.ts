/**
 * Advocates on the backend case. The backend records one representation per client, so
 * an advocate acting for two complainants is two representations; changing whom they act
 * for ends some and adds others, and changing the advocate replaces them all.
 *
 * Pure apart from the API it is handed, so it is tested without rendering the form.
 */

import { isApiError } from "@/lib/api";

import type { CaseFilingRepository } from "./data/repository";
import { representedIndices } from "./selectors";
import type { Advocate, Complainant, SavedAdvocate } from "./types";

export type AdvocateApi = Pick<CaseFilingRepository, "addAdvocate" | "endRepresentation">;

export type AdvocateSaveResult = Required<
  Pick<SavedAdvocate, "savedAdvocateId" | "representations">
> & { error?: unknown };

/** End a representation; one the backend no longer has (its client was removed) is gone already. */
async function end(api: AdvocateApi, caseId: string, representationId: string) {
  try {
    await api.endRepresentation(caseId, representationId);
  } catch (error) {
    if (!(isApiError(error) && error.status === 404)) throw error;
  }
}

/**
 * Bring an advocate's representations on the case in line with `clientIds`. If it fails
 * part way, the result still records what is on the case by then.
 */
export async function saveAdvocate(
  api: AdvocateApi,
  caseId: string,
  advocateId: string,
  clientIds: string[],
  saved: SavedAdvocate,
): Promise<AdvocateSaveResult> {
  const representations = { ...(saved.representations ?? {}) };
  try {
    // Another advocate in the same row: what the old one held is ended first.
    if (saved.savedAdvocateId && saved.savedAdvocateId !== advocateId) {
      for (const [client, id] of Object.entries(representations)) {
        await end(api, caseId, id);
        delete representations[client];
      }
    }
    for (const [client, id] of Object.entries(representations)) {
      if (clientIds.includes(client)) continue;
      await end(api, caseId, id);
      delete representations[client];
    }
    const toAdd = clientIds.filter((client) => !representations[client]);
    if (toAdd.length) {
      const ids = await api.addAdvocate(caseId, advocateId, toAdd);
      toAdd.forEach((client, i) => {
        if (ids[i]) representations[client] = ids[i];
      });
    }
    return { savedAdvocateId: advocateId, representations };
  } catch (error) {
    const held = Object.keys(representations).length > 0;
    return {
      savedAdvocateId: held ? (saved.savedAdvocateId ?? advocateId) : advocateId,
      representations,
      error,
    };
  }
}

/** Has this advocate changed since it was last saved, or never been saved? */
export function advocateChanged(
  advocateId: string,
  clientIds: string[],
  saved: SavedAdvocate,
): boolean {
  const held = Object.keys(saved.representations ?? {});
  return (
    saved.savedAdvocateId !== advocateId ||
    held.length !== clientIds.length ||
    clientIds.some((c) => !held.includes(c))
  );
}

/**
 * The complainant participants an advocate acts for; `undefined` for one not on the case
 * yet. A complainant appearing in person has no advocate, whatever the row says.
 */
export function advocateClientIds(
  advocate: Advocate,
  complainants: Complainant[],
  participantIdOf: (c: Complainant) => string | undefined,
): Array<string | undefined> {
  const represented = representedIndices(complainants);
  return advocate.forComplainants
    .filter((k) => represented.includes(k))
    .map((k) => {
      const complainant = complainants[k];
      return complainant ? participantIdOf(complainant) : undefined;
    });
}

/** End every representation an advocate holds, for when the row is removed or cleared. */
export async function endAdvocate(
  api: AdvocateApi,
  caseId: string,
  saved: SavedAdvocate,
): Promise<void> {
  for (const id of Object.values(saved.representations ?? {})) await end(api, caseId, id);
}

/**
 * Advocates name the complainants they act for by position, so removing complainant
 * `index` drops it from each advocate and moves the ones after it up one. Left alone, an
 * advocate for the third complainant would be saved for whoever moved into third place.
 */
export function withoutComplainant(advocates: Advocate[], index: number): void {
  for (const advocate of advocates) {
    advocate.forComplainants = advocate.forComplainants
      .filter((k) => k !== index)
      .map((k) => (k > index ? k - 1 : k));
  }
}

/** Who an advocate is: the register's id once found, and the bar number. */
export type AdvocateIdentity = Pick<Advocate, "advocateId" | "barNumber">;

/** The same advocate: the register's id when both have one, else the bar number. */
function sameAdvocate(a: AdvocateIdentity, b: AdvocateIdentity): boolean {
  if (a.advocateId && b.advocateId) return a.advocateId === b.advocateId;
  const bar = a.barNumber.trim().toUpperCase();
  return !!bar && bar === b.barNumber.trim().toUpperCase();
}

/**
 * Whether `candidate` is already an advocate on a row other than `rowId`. One row covers
 * every complainant an advocate acts for, so a second row for them would only map a
 * complainant to them twice; the search offers them as already added instead.
 */
export function advocateAddedElsewhere(
  advocates: Advocate[],
  rowId: string,
  candidate: AdvocateIdentity,
): boolean {
  return advocates.some((row) => row.id !== rowId && sameAdvocate(row, candidate));
}
