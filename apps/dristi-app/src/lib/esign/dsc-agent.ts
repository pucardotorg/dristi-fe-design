/**
 * The DSC signing utility on the person's own computer (spec 0038 §7): the browser posts
 * the backend's fields to it as JSON, the utility asks for the token's PIN, and it answers
 * with a detached signature (`pkcs7`, base64) or why it could not sign.
 *
 * It is not the DRISTI backend, so it is called with `fetch` rather than `@/lib/api`, and
 * only at an address on this computer: the fields name a document to sign, and the answer
 * is a signature in this person's name.
 */

import { isLocalHost } from "./esign-flow";
import type { SigningRequest } from "./types";

/** Why the utility gave no signature. */
export type DscAgentFailure =
  /** The backend named an address that is not on this computer. */
  | { kind: "bad-address" }
  /** Nothing answered: the utility is not running, or the browser was not let through. */
  | { kind: "unreachable" }
  /** The utility answered that it could not sign (wrong PIN, token removed, …). */
  | { kind: "failed"; message: string };

export class DscAgentError extends Error {
  constructor(readonly failure: DscAgentFailure) {
    super(failure.kind === "failed" ? failure.message : `DSC utility: ${failure.kind}`);
    this.name = "DscAgentError";
  }
}

export function isDscAgentError(error: unknown): error is DscAgentError {
  return error instanceof DscAgentError;
}

/** The utility's address, when it is on this computer; `null` otherwise. */
export function dscAgentUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  const web = parsed.protocol === "http:" || parsed.protocol === "https:";
  return web && isLocalHost(parsed) ? parsed.href : null;
}

/** The signature in the utility's answer, or the failure it reports. */
export function readDscAgentAnswer(body: unknown): string {
  const answer = typeof body === "object" && body !== null ? body : {};
  const status = "status" in answer ? answer.status : null;
  const pkcs7 = "pkcs7" in answer && typeof answer.pkcs7 === "string" ? answer.pkcs7.trim() : "";
  const error = "error" in answer && typeof answer.error === "string" ? answer.error.trim() : "";
  if (status === "ok" && pkcs7) return pkcs7;
  throw new DscAgentError({ kind: "failed", message: error });
}

type Fetch = typeof fetch;

/** Ask the utility to sign the backend's fields; answers the signature. */
export async function signWithDscAgent(
  request: SigningRequest,
  { fetchImpl = globalThis.fetch, signal }: { fetchImpl?: Fetch; signal?: AbortSignal } = {},
): Promise<string> {
  const url = dscAgentUrl(request.url);
  if (!url) throw new DscAgentError({ kind: "bad-address" });
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(request.fields),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    // `fetch` rejects without a response when nothing listens there, or when the utility
    // does not let this site's address through (CORS): the browser does not say which.
    throw new DscAgentError({ kind: "unreachable" });
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON: read as a failure with no message of its own.
  }
  return readDscAgentAnswer(body);
}
