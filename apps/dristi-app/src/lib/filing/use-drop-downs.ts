"use client";

/**
 * The filing form's drop-down options, from the backend's configuration (`drop-downs.ts`).
 *
 * Read once per tab and shared by every step. Until they arrive, and if they can't be read
 * (or the backend has no such configuration yet), each drop-down shows the form's own
 * options, which offer the same choices; a failed read is tried again when a step next
 * mounts. Other tabs need not see a change at once: the lists change only when an
 * administrator edits a label.
 */

import * as React from "react";

import { isNotIntegratedError } from "@/lib/data/source";

import { getCaseFilingRepository } from "./data";
import { complainantEntityTypes, dropDownOptions } from "./drop-downs";
import type { Option } from "./options";
import type { DropDownLists } from "./types";

export type FilingDropDowns = {
  /** An accused institution's legal form. */
  entityType: Option[];
  /** A complainant institution's legal form: every entity type but "Other entity". */
  complainantEntityType: Option[];
  returnReason: Option[];
  natureOfDebt: Option[];
  modeOfService: Option[];
  nonDeliveryReason: Option[];
  paymentStatus: Option[];
};

let loading: Promise<DropDownLists> | null = null;

function loadDropDowns(): Promise<DropDownLists> {
  loading ??= getCaseFilingRepository()
    .getDropDowns()
    .catch((error: unknown) => {
      // Forget the failure, so the next step to mount asks again.
      loading = null;
      if (!isNotIntegratedError(error)) {
        console.warn("[filing] couldn't read the drop-down options", error);
      }
      return {};
    });
  return loading;
}

export function useDropDowns(): FilingDropDowns {
  const [lists, setLists] = React.useState<DropDownLists>({});
  React.useEffect(() => {
    let live = true;
    void loadDropDowns().then((read) => {
      if (live) setLists(read);
    });
    return () => {
      live = false;
    };
  }, []);

  return React.useMemo(() => {
    const entityType = dropDownOptions("entityType", lists.entityType);
    return {
      entityType,
      complainantEntityType: complainantEntityTypes(entityType),
      returnReason: dropDownOptions("returnReason", lists.returnReason),
      natureOfDebt: dropDownOptions("natureOfDebt", lists.natureOfDebt),
      modeOfService: dropDownOptions("modeOfService", lists.modeOfService),
      nonDeliveryReason: dropDownOptions("nonDeliveryReason", lists.nonDeliveryReason),
      paymentStatus: dropDownOptions("paymentStatus", lists.paymentStatus),
    };
  }, [lists]);
}
