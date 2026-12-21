"use client";

/**
 * The state's switches for the filing form, from the backend's public configuration
 * (`CaseFilingRepository.getFilingSettings`).
 *
 * Read once per tab and shared by every screen. Until they arrive, and if they can't be read,
 * every switch is off, as the backend treats a switch with no row: the form asks less, never
 * more than the state wants. A failed read is tried again when a screen next mounts.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";
import type { FilingSettings } from "./types";

const OFF: FilingSettings = { nativelyDigital: false, paperSigningConfirmation: false };

let loading: Promise<FilingSettings> | null = null;

function loadSettings(): Promise<FilingSettings> {
  loading ??= getCaseFilingRepository()
    .getFilingSettings()
    .catch((error: unknown) => {
      // Forget the failure, so the next screen to mount asks again.
      loading = null;
      if (!isNotIntegratedError(error)) {
        console.warn("[filing] couldn't read the filing settings", error);
      }
      return OFF;
    });
  return loading;
}

export function useFilingSettings(): FilingSettings {
  const [settings, setSettings] = React.useState<FilingSettings>(OFF);
  React.useEffect(() => {
    let live = true;
    void loadSettings().then((read) => {
      if (live) setSettings(read);
    });
    return () => {
      live = false;
    };
  }, []);
  return settings;
}
