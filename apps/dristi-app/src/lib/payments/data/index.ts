/**
 * Repository access for payments. `getRepository()` chooses the implementation once, on
 * first use: the sandbox (`indexeddb.ts`) or the backend (`http.ts`).
 *
 * It follows the filing's backend case (`caseFilingSource`), not `NEXT_PUBLIC_DATA_SOURCE`
 * alone, as e-sign does: what is paid is that case's bill, and the backend only bills a
 * real case. So it is the sandbox only when sign-in is in the sandbox too
 * (`npm run dev:sandbox`).
 */

import {
  AUTH_SOURCE,
  DATA_SOURCE,
  browserOnly,
  selectRepository,
  type OnlyContract,
} from "@/lib/data/source";
import { caseFilingSource } from "@/lib/filing/data";

import { HttpPaymentsRepository } from "./http";
import { IndexedDbPaymentsRepository } from "./indexeddb";
import type { PaymentsRepository } from "./repository";

export type { PaymentsRepository } from "./repository";

let instance: PaymentsRepository | null = null;

export function getRepository(): PaymentsRepository {
  instance ??= selectRepository<PaymentsRepository>(
    caseFilingSource(DATA_SOURCE, AUTH_SOURCE),
    "payments",
    {
      sandbox: browserOnly("payments", () => new IndexedDbPaymentsRepository()),
      http: () =>
        new HttpPaymentsRepository() satisfies OnlyContract<
          HttpPaymentsRepository,
          PaymentsRepository
        >,
    },
  );
  return instance;
}
