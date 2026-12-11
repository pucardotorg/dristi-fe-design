"use client";

/**
 * The police stations to suggest for an address, from its pincode
 * (`CaseFilingRepository.listPoliceStations`). Only suggestions: the station field stays
 * open to any name, so a failed read never blocks the form, it only says why the list is
 * empty. Each pincode is read once per tab; a failed read is tried again next time.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";

export type PoliceStations =
  /** No 6-digit pincode yet, so nothing to suggest. */
  | { status: "no-pincode" }
  | { status: "loading" }
  | { status: "ready"; stations: string[] }
  | { status: "not-connected" }
  | { status: "failed" };

const cache = new Map<string, Promise<string[]>>();

function stationsFor(pin: string): Promise<string[]> {
  let p = cache.get(pin);
  if (!p) {
    p = getCaseFilingRepository()
      .listPoliceStations(pin)
      .catch((error: unknown) => {
        cache.delete(pin);
        throw error;
      });
    cache.set(pin, p);
  }
  return p;
}

/** The 6 digits of a pincode, or `null` while it is not complete. */
export function completePincode(pincode: string): string | null {
  const pin = pincode.replace(/\D/g, "");
  return pin.length === 6 ? pin : null;
}

export function usePoliceStations(pincode: string): PoliceStations {
  const pin = completePincode(pincode);
  // Keyed by pincode, so a new one reads as "loading" without resetting state in the effect.
  const [result, setResult] = React.useState<{ pin: string; state: PoliceStations } | null>(null);

  React.useEffect(() => {
    if (!pin) return;
    let cancelled = false;
    stationsFor(pin).then(
      (stations) => {
        if (!cancelled) setResult({ pin, state: { status: "ready", stations } });
      },
      (error: unknown) => {
        if (cancelled) return;
        const state: PoliceStations = isNotIntegratedError(error)
          ? { status: "not-connected" }
          : { status: "failed" };
        setResult({ pin, state });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pin]);

  if (!pin) return { status: "no-pincode" };
  return result && result.pin === pin ? result.state : { status: "loading" };
}
