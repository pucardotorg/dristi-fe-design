/**
 * The Content-Security-Policy every response carries (`next.config.ts`). The browser
 * refuses any script, style, font, image, video, worker or frame from another origin, so
 * nothing is loaded from a public CDN (issue #44, docs/engineering/self-hosted-assets.md).
 * Data calls may reach only the origins in `connectOrigins`, and images may also come from
 * our own servers' image hosts in `imageOrigins`.
 *
 * `next.config.ts` imports this file, so it uses no `@/` imports.
 */

export type CspOptions = {
  /** `next dev`: React needs `eval` for its debugging stacks, and HMR a websocket. */
  dev: boolean;
  /** Other origins the browser may call for data (fetch, XHR), never for files. */
  connectOrigins: readonly string[];
  /** Our own servers' image hosts on another origin, such as where the CMS keeps a page's
   * image (`main_image_url`). Images only: never a public CDN. */
  imageOrigins?: readonly string[];
};

/** The reference lookups the filing forms call from the browser
 * (`lib/filing/lookups.ts`, `lib/bulk/reference.ts`). */
export const LOOKUP_ORIGINS: readonly string[] = [
  "https://ifsc.razorpay.com",
  "https://api.postalpincode.in",
];

/** Where the FasterFixes widget sends feedback unless told otherwise (`@fasterfixes/core`). */
export const FASTERFIXES_DEFAULT_ORIGIN = "https://www.faster-fixes.com";

export function contentSecurityPolicy({
  dev,
  connectOrigins,
  imageOrigins = [],
}: CspOptions): string {
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    // 'unsafe-inline': the App Router's inline bootstrap scripts and next-themes' no-flash
    // script. Nonces would make every page render dynamically (Next's CSP guide, "Without
    // Nonces"); the rule that matters here, same origin only, holds either way.
    ["script-src", ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])]],
    // Inline <style> blocks (companion rail, hearing timeline, charts) and style attributes.
    ["style-src", ["'self'", "'unsafe-inline'"]],
    // Uploads and scans preview from blob: URLs; a canvas snapshot is a data: URL. CMS
    // images come from our image host when one is configured (`imageOriginsFromEnv`).
    ["img-src", ["'self'", "data:", "blob:", ...imageOrigins]],
    ["font-src", ["'self'", "data:"]],
    // Uploaded and recorded video plays from blob: URLs.
    ["media-src", ["'self'", "blob:"]],
    // An uploaded PDF previews in an iframe from a blob: URL.
    ["frame-src", ["'self'", "blob:"]],
    // pdf.js runs its worker from /vendor/.
    ["worker-src", ["'self'", "blob:"]],
    [
      "connect-src",
      [
        "'self'",
        "blob:",
        "data:",
        ...connectOrigins,
        ...(dev ? ["ws://localhost:*", "ws://127.0.0.1:*"] : []),
      ],
    ],
    // Not 'none': Chrome shows a PDF through its viewer plugin, and a blob: PDF document
    // inherits this policy.
    ["object-src", ["'self'", "blob:"]],
    ["base-uri", ["'self'"]],
    // No `form-action`, on purpose: Aadhaar e-sign posts a form straight to C-DAC, a
    // top-level POST to the provider URL the backend returns
    // (`components/esign/post-provider-form.ts`). `form-action 'self'` would block it, so a
    // form-action added later must name C-DAC's origin. `csp.test.ts` holds this.
  ];
  return directives
    .map(([name, sources]) => `${name} ${[...new Set(sources)].join(" ")}`)
    .join("; ");
}

export type CspEnv = {
  NEXT_PUBLIC_FASTERFIXES_PROJECT_ID?: string;
  NEXT_PUBLIC_FASTERFIXES_API_ORIGIN?: string;
  /** Our image hosts, comma- or space-separated origins: `https://media.example.org`. */
  CSP_IMAGE_ORIGINS?: string;
};

/**
 * The image origins this build allows besides its own: `CSP_IMAGE_ORIGINS`, read at build
 * time. Each must be an http(s) URL and only its origin is kept, so a path, a typo or a
 * wildcard can never open images to every site. Unset, images come from this app only.
 */
export function imageOriginsFromEnv(env: CspEnv): string[] {
  const listed = (env.CSP_IMAGE_ORIGINS ?? "").split(/[\s,]+/).filter(Boolean);
  const origins = listed.map(originOf).filter((origin): origin is string => origin !== null);
  return [...new Set(origins)];
}

/**
 * The data origins this build calls: the lookups, and FasterFixes when its widget is on.
 * Mirrors `components/feedback-provider.tsx`, which mounts the widget only when a project
 * ID is set and points it at the API origin when one is given.
 */
export function connectOriginsFromEnv(env: CspEnv): string[] {
  const origins = [...LOOKUP_ORIGINS];
  if (env.NEXT_PUBLIC_FASTERFIXES_PROJECT_ID) {
    const api = originOf(env.NEXT_PUBLIC_FASTERFIXES_API_ORIGIN || FASTERFIXES_DEFAULT_ORIGIN);
    if (api) origins.push(api);
  }
  return origins;
}

/** `https://host[:port]` of an http(s) URL; `null` for anything else. */
function originOf(url: string): string | null {
  try {
    const { origin, protocol } = new URL(url.trim());
    return protocol === "https:" || protocol === "http:" ? origin : null;
  } catch {
    return null;
  }
}
