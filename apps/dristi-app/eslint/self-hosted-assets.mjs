/**
 * `self-hosted/no-remote-assets`: no public CDN (issue #44). Every script, style, font,
 * image and video is served by this app; this rule catches a remote one at PR time and the
 * Content-Security-Policy (`src/lib/security/csp.ts`) refuses one in the browser. See
 * docs/engineering/self-hosted-assets.md.
 *
 * It is a rule of its own, not options on `no-restricted-imports` or `no-restricted-syntax`:
 * in flat config a later block that names the same rule replaces its options for every file
 * both blocks match, so the data-seam rules for screens and lib/ silently dropped these
 * bans. Nothing else names this rule. `src/lib/security/self-hosted-lint.test.ts` lints with
 * the real config to keep it that way.
 */

/** `https://…`, `http://…` or protocol-relative `//…`, at the start of the value. */
const REMOTE = String.raw`/^(https?:)?\/\//`;
/** The same at the start of any `srcset` candidate: `/a.webp 1x, https://…/b.webp 2x`. */
const REMOTE_CANDIDATE = String.raw`/(^|,)\s*(https?:)?\/\//`;

/** Elements that load what their URL attribute points at. `<a>`/`Link` only navigate. */
const ASSET_ELEMENT = String.raw`JSXOpeningElement[name.name=/^(script|link|img|iframe|video|audio|source|track|embed|object|image|use|Image|Script)$/]`;
const ASSET_ATTRIBUTE = String.raw`JSXAttribute[name.name=/^(src|href|poster|data|xlinkHref)$/]`;
const SRCSET_ATTRIBUTE = String.raw`JSXAttribute[name.name=/^(srcSet|imageSrcSet)$/]`;
const ASSET_PROPERTY = String.raw`AssignmentExpression[left.property.name=/^(src|poster|workerSrc)$/]`;
const SRCSET_PROPERTY = String.raw`AssignmentExpression[left.property.name=/^(srcset|imageSrcset)$/]`;
const ASSET_CONSTRUCTOR = String.raw`NewExpression[callee.name=/^(Worker|SharedWorker|Audio)$/]`;

/** Hosts that only ever serve files: named anywhere in a string, they are an asset. */
const CDN_HOSTS = String.raw`/(unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev|fonts\.googleapis\.com|fonts\.gstatic\.com|ajax\.googleapis\.com|storage\.googleapis\.com|code\.jquery\.com|bootstrapcdn\.com|fontawesome\.com|use\.typekit\.net|cdn\.tailwindcss\.com|cloudfront\.net|akamaihd\.net|raw\.githubusercontent\.com|gravatar\.com|youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|vimeo\.com|vimeocdn\.com)/`;

const GOOGLE_FONTS = String.raw`/^(@next|next)\/font\/google$/`;

/** A string or template literal under `scope` whose value is remote per `pattern`. */
const remoteValue = (scope, pattern) => [
  `${scope} Literal[value=${pattern}]`,
  `${scope} TemplateLiteral[quasis.0.value.raw=${pattern}]`,
];

const REMOTE_ASSETS = [
  ...remoteValue(`${ASSET_ELEMENT} > ${ASSET_ATTRIBUTE}`, REMOTE),
  `${ASSET_ELEMENT} > ${SRCSET_ATTRIBUTE} Literal[value=${REMOTE_CANDIDATE}]`,
  `${ASSET_ELEMENT} > ${SRCSET_ATTRIBUTE} TemplateElement[value.raw=${REMOTE_CANDIDATE}]`,
  ...remoteValue(ASSET_PROPERTY, REMOTE),
  ...remoteValue(SRCSET_PROPERTY, REMOTE_CANDIDATE),
  ...remoteValue(ASSET_CONSTRUCTOR, REMOTE),
  ...remoteValue("ImportExpression", REMOTE),
  `Literal[value=${CDN_HOSTS}]`,
  `TemplateElement[value.raw=${CDN_HOSTS}]`,
];

const GOOGLE_FONT_IMPORTS = [
  `ImportDeclaration[source.value=${GOOGLE_FONTS}]`,
  `ExportNamedDeclaration[source.value=${GOOGLE_FONTS}]`,
  `ExportAllDeclaration[source.value=${GOOGLE_FONTS}]`,
  `ImportExpression[source.value=${GOOGLE_FONTS}]`,
  `CallExpression[callee.name="require"][arguments.0.value=${GOOGLE_FONTS}]`,
];

/** @type {import("eslint").Rule.RuleModule} */
const noRemoteAssets = {
  meta: {
    type: "problem",
    docs: {
      description: "Serve every script, style, font, image and video from this app (issue #44).",
    },
    messages: {
      remoteAsset:
        "Serve scripts, styles, fonts, images and video from this app, not a CDN or another site (issue #44, docs/engineering/self-hosted-assets.md).",
      googleFont:
        "Use next/font/local: next/font/google downloads the font from Google on every build (issue #44, docs/engineering/self-hosted-assets.md).",
    },
    schema: [],
  },
  create(context) {
    // One report per node, though a remote URL on an asset element can match twice.
    const reported = new Set();
    const report = (messageId) => (node) => {
      if (reported.has(node)) return;
      reported.add(node);
      context.report({ node, messageId });
    };
    return Object.fromEntries([
      ...REMOTE_ASSETS.map((selector) => [selector, report("remoteAsset")]),
      ...GOOGLE_FONT_IMPORTS.map((selector) => [selector, report("googleFont")]),
    ]);
  },
};

export const selfHostedAssets = {
  meta: { name: "self-hosted" },
  rules: { "no-remote-assets": noRemoteAssets },
};
