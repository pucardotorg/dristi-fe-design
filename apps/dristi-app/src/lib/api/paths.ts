/**
 * Where the API proxy is mounted on this app's origin. The browser client calls paths
 * under it and the proxy serves them, so both import it from here: if they drifted apart,
 * every API call would fail. The route folder `app/api/v1/` must match it too — a folder
 * name cannot import, so change that by hand with this.
 */
export const API_BASE_PATH = "/api/v1";

/**
 * The backend embeds absolute links to its own origin (`https://be…/api/v1/…`). The
 * session cookie lives on this app's origin, so a link the browser opens must go through
 * the proxy: keep the path after `/api/v1/` and put it under `API_BASE_PATH`. Anything
 * else comes back unchanged.
 */
export function toProxyUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const apiPrefix = "/api/v1/";
    const index = url.pathname.indexOf(apiPrefix);
    if (index !== -1) {
      return `${API_BASE_PATH}/${url.pathname.slice(index + apiPrefix.length)}${url.search}`;
    }
  } catch {
    // Not an absolute URL: nothing to rewrite.
  }
  return raw;
}
