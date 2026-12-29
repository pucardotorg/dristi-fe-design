/**
 * Repository access for the court side's case lists. `getEmployeeRepository()` is the one
 * place that chooses the implementation, from `NEXT_PUBLIC_DATA_SOURCE`
 * (`lib/data/source.ts`): the demo court (`sandbox.ts`) or the backend (`http.ts`).
 */

import { repositoryFor, type OnlyContract } from "@/lib/data/source";

import { HttpEmployeeRepository } from "./http";
import type { EmployeeRepository } from "./repository";
import { SandboxEmployeeRepository } from "./sandbox";

export type { CauseLists, EmployeeRepository } from "./repository";

export const getEmployeeRepository = repositoryFor<EmployeeRepository>("employee", {
  sandbox: () => new SandboxEmployeeRepository(),
  http: () =>
    new HttpEmployeeRepository() satisfies OnlyContract<HttpEmployeeRepository, EmployeeRepository>,
});
