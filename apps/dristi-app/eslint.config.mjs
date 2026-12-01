import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

/**
 * No public CDN (issue #44): every script, style, font, image and video is served by this
 * app. These rules catch a remote asset at PR time; the Content-Security-Policy in
 * next.config.ts refuses one in the browser. See docs/self-hosted-assets.md.
 */
const SELF_HOST =
  "Serve scripts, styles, fonts, images and video from this app, not a CDN or another site (issue #44, docs/self-hosted-assets.md).";

/** `https://…`, `http://…` or protocol-relative `//…`. */
const REMOTE = String.raw`/^(https?:)?\/\//`;

/** Elements that load what their URL attribute points at. `<a>`/`Link` only navigate. */
const ASSET_ELEMENT = String.raw`JSXOpeningElement[name.name=/^(script|link|img|iframe|video|audio|source|track|embed|object|image|use|Image|Script)$/]`;
const ASSET_ATTRIBUTE = String.raw`JSXAttribute[name.name=/^(src|srcSet|href|poster|data|xlinkHref)$/]`;
const ASSET_PROPERTY = String.raw`AssignmentExpression[left.property.name=/^(src|srcset|poster|workerSrc)$/]`;
const ASSET_CONSTRUCTOR = String.raw`NewExpression[callee.name=/^(Worker|SharedWorker|Audio)$/]`;

/** Hosts that only ever serve files: named anywhere in a string, they are an asset. */
const CDN_HOSTS = String.raw`/(unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev|fonts\.googleapis\.com|fonts\.gstatic\.com|ajax\.googleapis\.com|storage\.googleapis\.com|code\.jquery\.com|bootstrapcdn\.com|fontawesome\.com|use\.typekit\.net|cdn\.tailwindcss\.com|cloudfront\.net|akamaihd\.net|raw\.githubusercontent\.com|gravatar\.com|youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|vimeo\.com|vimeocdn\.com)/`;

const remoteAsset = (selector) => [
  { selector: `${selector} Literal[value=${REMOTE}]`, message: SELF_HOST },
  { selector: `${selector} TemplateLiteral[quasis.0.value.raw=${REMOTE}]`, message: SELF_HOST },
];

const noPublicCdn = {
  files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [
          { name: "next/font/google", message: `Use next/font/local. ${SELF_HOST}` },
          { name: "@next/font/google", message: `Use next/font/local. ${SELF_HOST}` },
        ],
      },
    ],
    "no-restricted-syntax": [
      "error",
      ...remoteAsset(`${ASSET_ELEMENT} > ${ASSET_ATTRIBUTE}`),
      ...remoteAsset(ASSET_PROPERTY),
      ...remoteAsset(ASSET_CONSTRUCTOR),
      ...remoteAsset("ImportExpression"),
      { selector: `Literal[value=${CDN_HOSTS}]`, message: SELF_HOST },
      { selector: `TemplateElement[value.raw=${CDN_HOSTS}]`, message: SELF_HOST },
    ],
  },
};

/*
 * Screens never touch data sources (AGENTS.md "Data"; .agents/policies/data-seam.md).
 * A screen gets data from its feature's store or hook, or `getRepository()`, so the same
 * file works in sandbox and api mode and connecting the backend never edits a screen.
 */
const SCREENS = ["src/components/**/*.{ts,tsx}", "src/app/**/*.{ts,tsx}"];
// Route handlers are the demo server (bulk, provakil) and the backend proxy, not screens.
const NOT_SCREENS = ["src/app/api/**", "src/app/provakil/api/**"];

// The app's own `lib/` through the `@/lib/…` alias or a relative path (`../../lib/…`);
// a package's deep path (`somepkg/lib/api`) is left alone.
const appLib = (...paths) => paths.flatMap((path) => [`@/lib/${path}`, `.*/**/lib/${path}`]);

const BACKEND_IMPORTS = {
  group: appLib("api", "api/*", "server", "server/*", "**/data/http"),
  message:
    "Screens get data from the feature's repository or store, not the API. See AGENTS.md, Data.",
};
const SANDBOX_MESSAGE =
  "Fixtures and sandbox code belong behind the feature's repository. Use getRepository() or the feature's store/hook. See AGENTS.md, Data.";
// `**/sandbox` covers a feature's `data/sandbox` and its demo data module (`lib/tasks/sandbox`).
const SANDBOX_IMPORTS = {
  group: appLib("**/fixtures", "**/data/indexeddb", "**/sandbox"),
  message: SANDBOX_MESSAGE,
};
// The same without fixtures, for the screens still excused from the fixtures rule only.
const SANDBOX_CODE_IMPORTS = {
  group: appLib("**/data/indexeddb", "**/sandbox"),
  message: SANDBOX_MESSAGE,
};
const STORAGE_MESSAGE =
  "Screens don't keep data in browser storage: data goes through a repository, UI preferences through useLocalStorageValue (@/hooks/use-local-storage-value).";
const STORAGE_APIS = ["localStorage", "sessionStorage", "indexedDB"];
const STORAGE_GLOBALS = STORAGE_APIS.map((name) => ({ name, message: STORAGE_MESSAGE }));
const SCREEN_IDB = [{ name: "idb", message: STORAGE_MESSAGE }];
const STORAGE_PROPERTIES = ["window", "globalThis", "self"].flatMap((object) =>
  STORAGE_APIS.map((property) => ({
    object,
    property,
    message: STORAGE_MESSAGE,
  })),
);

/*
 * In lib/, browser storage and IndexedDB belong only in a feature's sandbox, behind its
 * repository, so data never bypasses the data switch. UI preferences use
 * useLocalStorageValue from @/hooks, which is outside lib/.
 */
const LIB = ["src/lib/**/*.{ts,tsx}"];
const LIB_SANDBOXES = [
  "src/lib/**/data/indexeddb.ts",
  "src/lib/**/data/sandbox.ts",
  "src/lib/**/*.test.ts",
];
const LIB_STORAGE_MESSAGE =
  "In lib/, keep data in the feature's sandbox (lib/<feature>/data/indexeddb.ts; start one with npm run new:data) and reach it through getRepository(). UI preferences use useLocalStorageValue.";
const LIB_STORAGE_GLOBALS = STORAGE_APIS.map((name) => ({ name, message: LIB_STORAGE_MESSAGE }));
const LIB_STORAGE_PROPERTIES = STORAGE_PROPERTIES.map((rule) => ({
  ...rule,
  message: LIB_STORAGE_MESSAGE,
}));
const LIB_IDB = { paths: [{ name: "idb", message: LIB_STORAGE_MESSAGE }] };
// lib/ modules that kept data or UI state in browser storage before the rule existed: demo
// stores and UI preferences. Each comes off when its feature moves behind a repository
// (npm run new:data) or its preference moves to useLocalStorageValue.
const LIB_STILL_USE_STORAGE = [
  "src/lib/advocate/new-account.ts",
  "src/lib/applications/store.ts",
  "src/lib/bulk/setup-repository.ts",
  "src/lib/employee/browser-record.ts",
  "src/lib/employee/cognizance-layout.ts",
  "src/lib/employee/demo-seed.ts",
  "src/lib/employee/deposition-shortcuts.ts",
  "src/lib/employee/nav-layout.ts",
  "src/lib/employee/nav-shown.ts",
  "src/lib/employee/next-hearing-entry.ts",
  "src/lib/employee/order-shortcuts.ts",
  "src/lib/employee/session.ts",
  "src/lib/filing/details-formats.ts",
  "src/lib/filing/linked-complaints.ts",
  "src/lib/filing/profile.tsx",
  "src/lib/filing/sample-drafts.ts",
  "src/lib/filing/scrutiny-demo.ts",
  "src/lib/vakalatnama/store.ts",
];
// Bulk filing's browser store: a sandbox-only demo (lib/filing/data/http.ts says so).
const LIB_STILL_IMPORT_IDB = ["src/lib/bulk/store.browser.ts"];

/*
 * Screens that broke the rule before it existed. Each is excused only from the rule it
 * breaks, and comes off its list when it moves behind a repository; new code is checked
 * in full. Bracketed route folders are written with `*`, because brackets are glob syntax.
 */
const STILL_IMPORT_FIXTURES = [
  "src/app/(app)/cases/folders/*/page.tsx",
  "src/app/(app)/raise-application/page.tsx",
  "src/components/cases/case-applications.tsx",
  "src/components/cases/case-detail.tsx",
  "src/components/cases/case-timeline.tsx",
  "src/components/cases/submit-documents-form.tsx",
  "src/components/employee/scrutiny/scrutiny-queue.tsx",
];
const STILL_USE_STORAGE = [
  "src/app/join/*/join-flow.tsx",
  "src/components/advocate/advocate-home.tsx",
  "src/components/cases/use-cases-table-columns.ts",
  "src/components/employee/cognizance-case-screen.tsx",
  "src/components/employee/use-cause-list-columns.ts",
  "src/components/feedback-provider.tsx",
  "src/components/filing/sections/preview-section.tsx",
  "src/components/filing/sign-link/sign-link-screen.tsx",
  "src/components/scrutiny/correction-screen.tsx",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  noPublicCdn,
  // Last, so it switches off the style rules above and Prettier alone formats.
  prettier,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/vendor/**"]),
  {
    files: SCREENS,
    ignores: NOT_SCREENS,
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: SCREEN_IDB, patterns: [BACKEND_IMPORTS, SANDBOX_IMPORTS] },
      ],
      "no-restricted-globals": ["error", ...STORAGE_GLOBALS],
      "no-restricted-properties": ["error", ...STORAGE_PROPERTIES],
    },
  },
  // Rule options replace rather than merge, so this keeps every ban but fixtures for these files.
  {
    files: STILL_IMPORT_FIXTURES,
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: SCREEN_IDB, patterns: [BACKEND_IMPORTS, SANDBOX_CODE_IMPORTS] },
      ],
    },
  },
  {
    files: STILL_USE_STORAGE,
    rules: { "no-restricted-globals": "off", "no-restricted-properties": "off" },
  },
  {
    files: LIB,
    ignores: LIB_SANDBOXES,
    rules: {
      "no-restricted-imports": ["error", LIB_IDB],
      "no-restricted-globals": ["error", ...LIB_STORAGE_GLOBALS],
      "no-restricted-properties": ["error", ...LIB_STORAGE_PROPERTIES],
    },
  },
  {
    files: LIB_STILL_USE_STORAGE,
    rules: { "no-restricted-globals": "off", "no-restricted-properties": "off" },
  },
  {
    files: LIB_STILL_IMPORT_IDB,
    rules: { "no-restricted-imports": "off" },
  },
]);

export default eslintConfig;
