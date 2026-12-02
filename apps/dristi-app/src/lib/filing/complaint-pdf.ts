import { isApiError } from "@/lib/api";

/**
 * The court's server answered, and would not make the Complaint PDF — it refused this
 * draft as it stands (a 4xx other than a lapsed session, a missing draft or "too many requests"). Trying again
 * would get the same answer, so the screen says so instead of offering a retry; a
 * network failure or a server error is worth another try.
 *
 * Preview fetches the PDF on an incomplete filing (owner, 2026-12-03); whether the
 * backend renders every incomplete draft is not confirmed, which is why this exists.
 */
export function complaintPdfRefused(error: unknown): boolean {
  if (!isApiError(error) || error.kind !== "http") return false;
  const { status } = error;
  return status >= 400 && status < 500 && ![401, 403, 404, 429].includes(status);
}
