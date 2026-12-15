"use client";

/**
 * The police stations every station field suggests: all the backend lists
 * (`CaseFilingRepository.listAllPoliceStations`), with no pincode needed, for the demo
 * (2026-12-14). Only suggestions: the station field stays open to any name, so a failed
 * read never blocks the form, it only says why the list is empty. Read once per tab; a
 * failed read is tried again next time.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";

export type PoliceStations =
  | { status: "loading" }
  | { status: "ready"; stations: string[] }
  | { status: "not-connected" }
  | { status: "failed" };

/**
 * A station as the dropdown shows it: the backend names a station by its place alone
 * ("SECTOR 17"), so "Police Station" is added, as the sandbox's names already carry it.
 * A name that already ends with it is left as it is. For display only: the filing saves
 * the name as the backend gave it, the same as the pincode-based list will.
 */
export function stationLabel(name: string): string {
  const trimmed = name.trim();
  return /police station$/i.test(trimmed) ? trimmed : `${trimmed} Police Station`;
}

/** The stations a field offers: the backend's names, trimmed, without blanks or repeats. */
export function distinctStations(names: readonly string[]): string[] {
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))];
}

let cached: Promise<string[]> | null = null;

function allStations(): Promise<string[]> {
  cached ??= getCaseFilingRepository()
    .listAllPoliceStations()
    .then(distinctStations)
    .catch((error: unknown) => {
      cached = null;
      throw error;
    });
  return cached;
}

export function usePoliceStations(): PoliceStations {
  const [state, setState] = React.useState<PoliceStations>({ status: "loading" });

  React.useEffect(() => {
    let cancelled = false;
    allStations().then(
      (stations) => {
        if (!cancelled) setState({ status: "ready", stations });
      },
      (error: unknown) => {
        if (cancelled) return;
        setState(isNotIntegratedError(error) ? { status: "not-connected" } : { status: "failed" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
