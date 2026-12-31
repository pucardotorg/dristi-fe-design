/**
 * Noticing, app-wide, that the person's sign-in has ended while they were using the app,
 * and getting them back to where they were once they sign in again.
 *
 * Every backend call goes through the app's API client, which tells listeners of each
 * error response (`subscribeToHttpErrors`). The signed-in shell watches with
 * `watchSessionEnd` and opens one "Your session has ended" dialog, so no screen has to
 * handle an expired session itself. A screen with its own message for a failed call
 * (filing's "couldn't reopen the case", say) only stays quiet when the cause is this.
 *
 * The backend reports an ended session as a 401, or with E00102 (credentials not
 * provided) or E00103 (incorrect credentials). E00102 is declared a 401 but has arrived
 * as a 403, so the codes count whatever the status (dristi-fe-develop#102).
 */

import { isApiError, subscribeToHttpErrors, type FailedRequest } from "@/lib/api";

/** "Credentials not provided" and "incorrect credentials": the session has ended. */
const SESSION_ENDED_CODES = ["E00102", "E00103"] as const;

/** Where the citizen signs in. */
export const CITIZEN_SIGN_IN_PATH = "/citizen";

/** The query parameter that carries the page to return to after signing in again. */
export const RETURN_PATH_PARAM = "next";

/**
 * The sign-in calls themselves, where a 401 means a wrong password or code, and sign-out,
 * which is expected to find the session gone. Those never mean "your session ended".
 */
function isSignInCall(path: string): boolean {
  return path === "sessions" || path === "users" || path.startsWith("auth/");
}

/**
 * True when the backend refused a call because the sign-in has ended. For a screen
 * deciding what to say about a call it made; never true of the sign-in calls, which a
 * screen reads through the auth service instead.
 */
export function isSessionEndedResponse(error: unknown): boolean {
  if (!isApiError(error) || error.kind !== "http") return false;
  if (SESSION_ENDED_CODES.some((code) => error.hasCode(code))) return true;
  return error.status === 401;
}

/** True when this failed call means the person's sign-in has ended. */
export function isSessionEndedError(error: unknown, request: FailedRequest): boolean {
  return !isSignInCall(request.path) && isSessionEndedResponse(error);
}

/**
 * Call `onEnded` each time a backend call finds the session ended, until the returned
 * function is called. In the sandbox nothing reaches the backend, so it never fires.
 */
export function watchSessionEnd(onEnded: () => void): () => void {
  return subscribeToHttpErrors((error, request) => {
    if (isSessionEndedError(error, request)) onEnded();
  });
}

/**
 * A page this app may send someone back to: a path on this site, never another site
 * (`//evil.example`, `/\evil.example`) or the sign-in itself. Anything else is null.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/")) return null;
  if (value.startsWith("//") || value.startsWith("/\\")) return null;
  // Control characters (a tab or newline the URL parser drops) can turn "/\t/x" into "//x".
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  const pathname = value.split(/[?#]/, 1)[0];
  if (pathname === CITIZEN_SIGN_IN_PATH || pathname.startsWith(`${CITIZEN_SIGN_IN_PATH}/`)) {
    return null;
  }
  return value;
}

/** The sign-in page, set to bring the person back to `returnTo` afterwards. */
export function signInAgainPath(returnTo: string): string {
  const path = safeReturnPath(returnTo);
  if (!path) return CITIZEN_SIGN_IN_PATH;
  return `${CITIZEN_SIGN_IN_PATH}?${new URLSearchParams({ [RETURN_PATH_PARAM]: path })}`;
}
