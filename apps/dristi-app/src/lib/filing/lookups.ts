"use client";

/**
 * Reference lookups the form offers:
 *
 *   - IFSC → bank + branch     the case filing repository's `findBankBranch` (the backend's
 *                              bank locations; the sandbox asks the public IFSC directory)
 *   - PIN  → district + state  the case filing repository's `findPinArea` (the backend's
 *                              pincode locations; the sandbox knows a few demo pincodes)
 *
 * Both are best-effort: on a network failure the person just types the value. The bar
 * council has no public registry, so advocate names are typed.
 */

import { getCaseFilingRepository } from "./data";
import type { BankBranch, PinArea } from "./types";

export type IfscResult = BankBranch;

const ifscCache = new Map<string, Promise<IfscResult | null>>();

export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** A cheque's serial number: exactly six digits (the first MICR set), as the backend requires. */
export const CHEQUE_NUMBER_PATTERN = /^[0-9]{6}$/;

/** A bank account number as the backend accepts it on a cheque (`CHQ-7a`): 9 to 18 digits. */
export const ACCOUNT_NUMBER_PATTERN = /^[0-9]{9,18}$/;

/** An account number as typed, without the spaces and hyphens people group it with. */
export function normaliseAccountNumber(value: string): string {
  return value.replace(/[\s-]/g, "");
}

/** Whether a typed account number is one the backend would refuse. Empty is not wrong. */
export function accountNumberInvalid(value: string): boolean {
  const number = normaliseAccountNumber(value);
  return !!number && !ACCOUNT_NUMBER_PATTERN.test(number);
}

/** Bank details for an IFSC, `null` when the code is not known. Throws on network error. */
export function lookupIfsc(code: string): Promise<IfscResult | null> {
  const ifsc = code.trim().toUpperCase();
  if (!IFSC_PATTERN.test(ifsc)) return Promise.resolve(null);
  let p = ifscCache.get(ifsc);
  if (!p) {
    p = getCaseFilingRepository()
      .findBankBranch(ifsc)
      .catch((e) => {
        ifscCache.delete(ifsc);
        throw e;
      });
    ifscCache.set(ifsc, p);
  }
  return p;
}

export type PinResult = PinArea & { pin: string };

/** The district and state a resolved PIN lookup should write, with which of the two it wrote. */
export type PinFillUpdate = {
  district: string;
  state: string;
  filled: { district: boolean; state: boolean };
};

/**
 * What a resolved PIN lookup writes into an address.
 *
 * A *changed* PIN means a different area, so district and state refresh to the new one
 * (issue #58): district always, state only when the lookup's spelling matches one the
 * select offers. `appliedPin` is the PIN whose area the fields already reflect — the one
 * saved with the address, or the last one the lookup filled. When the lookup is for that
 * same PIN (a first load or a revisit) only still-blank fields are filled, so nothing the
 * person saved is overwritten without a change. Returns `null` when there is nothing to do.
 */
export function pinLookupFill(
  hit: Pick<PinResult, "pin" | "district" | "state">,
  current: { district: string; state: string },
  appliedPin: string | null,
  states: readonly string[],
): PinFillUpdate | null {
  const stateHit = states.find((s) => s.toLowerCase() === hit.state.trim().toLowerCase());
  const pinChanged = hit.pin !== appliedPin;
  const fillDistrict = pinChanged || !current.district.trim();
  const fillState = (pinChanged || !current.state.trim()) && !!stateHit;
  if (!fillDistrict && !fillState) return null;
  return {
    district: fillDistrict ? hit.district : current.district,
    state: fillState && stateHit ? stateHit : current.state,
    filled: { district: fillDistrict, state: fillState },
  };
}

/**
 * What to do with the district and state when the pincode now in the field is unknown to the
 * backend. A value the *previous* lookup filled belonged to that pincode, so it is cleared;
 * one the filer typed or picked (or a saved address's, which no lookup filled) is theirs and
 * stays. `null` when there is nothing to clear.
 */
export function pinMissClear(
  current: { district: string; state: string },
  filled: { pin: string; district: boolean; state: boolean } | null,
  pin: string,
): { district: string; state: string } | null {
  if (!filled || filled.pin === pin) return null;
  const district = filled.district ? "" : current.district;
  const state = filled.state ? "" : current.state;
  if (district === current.district && state === current.state) return null;
  return { district, state };
}

const pinCache = new Map<string, Promise<PinResult | null>>();

/** District and state for a 6-digit PIN, `null` when unknown. Throws on network error. */
export function lookupPin(pin: string): Promise<PinResult | null> {
  const p6 = pin.replace(/\D/g, "");
  if (p6.length !== 6) return Promise.resolve(null);
  let p = pinCache.get(p6);
  if (!p) {
    p = getCaseFilingRepository()
      .findPinArea(p6)
      .then((area) => (area ? { pin: p6, ...area } : null))
      .catch((e) => {
        pinCache.delete(p6);
        throw e;
      });
    pinCache.set(p6, p);
  }
  return p;
}
