"use client";

/**
 * A case's exhibit and witness numbers, kept in step wherever they show: the case file,
 * the Documents and Parties tabs and an order's items. Every reader of one case shares
 * one answer; an order that is triggered in any tab refreshes them all.
 */

import * as React from "react";

import { useCourt } from "@/components/court/court-provider";
import type { CourtId } from "@/lib/court/profiles";
import { isNotIntegratedError } from "@/lib/data/source";

import { getCasesRepository } from "./data";
import type { CaseNumbering, NumberingStep } from "./numbering";

export type CaseNumberingState =
  | { status: "loading" }
  | { status: "ready"; numbering: CaseNumbering }
  /** The backend doesn't answer `getNumbering` yet: a known state, not a failure. */
  | { status: "not-connected" }
  | { status: "error" };

const LOADING: CaseNumberingState = { status: "loading" };

/** By `<state>:<case>`, since each state numbers in its own sequences. */
const states = new Map<string, CaseNumberingState>();
const listeners = new Set<() => void>();
const CHANNEL = "dristi-case-numbering";
let channel: BroadcastChannel | null = null;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => forgetNumbering();
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Read every case's numbers afresh: another tab changed them, or the sandbox was reset. */
export function forgetNumbering(): void {
  states.clear();
  emit();
}

function set(key: string, state: CaseNumberingState) {
  states.set(key, state);
  emit();
}

function load(key: string, caseId: string): void {
  if (states.has(key)) return;
  states.set(key, LOADING);
  getCasesRepository()
    .getNumbering(caseId)
    .then((numbering) => set(key, { status: "ready", numbering }))
    .catch((error: unknown) => {
      if (isNotIntegratedError(error)) console.warn(String(error));
      set(key, { status: isNotIntegratedError(error) ? "not-connected" : "error" });
    });
}

/** The numbers on a case. No `caseId` (an order with no case behind it) stays loading. */
export function useCaseNumbering(caseId: string | undefined): CaseNumberingState {
  const { court } = useCourt();
  const key = caseId ? `${court}:${caseId}` : "";
  const state = React.useSyncExternalStore(
    subscribe,
    () => states.get(key),
    () => undefined,
  );
  React.useEffect(() => {
    if (caseId && !state) load(key, caseId);
  }, [caseId, key, state]);
  return state ?? LOADING;
}

/** Give the numbers a triggered order asks for, and show them everywhere at once. */
export async function giveNumbers(
  court: CourtId,
  caseId: string,
  orderKey: string,
  steps: readonly NumberingStep[],
): Promise<void> {
  const numbering = await getCasesRepository().applyNumbering(caseId, orderKey, steps);
  set(`${court}:${caseId}`, { status: "ready", numbering });
  channel?.postMessage(null);
}
