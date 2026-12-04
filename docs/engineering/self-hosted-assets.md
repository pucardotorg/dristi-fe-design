# Self-hosted assets

The Dristi App serves every script, stylesheet, font, image and video itself. Nothing is
loaded from a public CDN or another site
([issue #44](https://github.com/pucardotorg/dristi-fe-develop/issues/44)). Read this before
adding a font, a library that loads files at runtime, an embed or any other asset.

## Where each kind of asset goes

| Asset                              | Put it here                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| JavaScript and CSS from npm        | Import it. Next bundles it and serves it from `/_next/static`.                                                                                                                                                                                                                                   |
| Fonts                              | Commit the `.woff2` files with their licence and load them with `next/font/local` (see `src/app/provakil/layout.tsx`).                                                                                                                                                                           |
| Images, PDFs, sample files         | `apps/dristi-app/public/`, referenced by path (`/brand/…`).                                                                                                                                                                                                                                      |
| Video and captions                 | `apps/dristi-app/public/videos/`, played with `<video>` and a `<track>` (see `components/onboarding/video-slot.tsx`).                                                                                                                                                                            |
| Files a library fetches at runtime | Copy them out of `node_modules` in `apps/dristi-app/scripts/copy-runtime-assets.mjs` into `public/vendor/`, then point the library at that path. The pdf.js worker works this way.                                                                                                               |
| CMS images                         | Our own servers only: this app, or our image host listed in `CSP_IMAGE_ORIGINS` at build time. A CMS page's image (`main_image_url`) and any image in its markdown (`components/cms/cms-markdown.tsx`) load from whatever URL the CMS gives; one from a host not listed shows as a broken image. |

Do not use `next/font/google`. It serves the font from this app but downloads it from Google
on every build and dev run. Do not embed YouTube, Vimeo or similar players either: they load
their own scripts, styles and images from their own servers.

## What keeps it this way

| Check                                                                                        | Runs in                       | Catches                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint rule `self-hosted/no-remote-assets` (`apps/dristi-app/eslint/self-hosted-assets.mjs`) | `npm run lint`, CI            | `next/font/google`; a remote URL in the `src`/`href`/`poster` of `script`, `link`, `img`, `iframe`, `video`, `Image`, `Script` and similar, or in any candidate of a `srcSet`; one assigned to `.src`, `.srcset` or `workerSrc`, given to `new Worker` or `import()`; a known CDN or video host in any string |
| `src/lib/security/remote-assets.test.ts`                                                     | `npm run test:app`, CI        | A remote `url()`, `@import`, `src` or `href`, or any remote `srcset` candidate, in a CSS, SVG or HTML file under `src/` or `public/` (ESLint does not read these)                                                                                                                                             |
| Content-Security-Policy (`src/lib/security/csp.ts`, set in `next.config.ts`)                 | Every browser, every response | Anything that gets past the two above, including files a dependency tries to load. The browser refuses scripts, styles, fonts, images, media, workers and frames from any other origin.                                                                                                                       |

Links that only navigate (`<a href>`, `Link`) to other sites are fine.

The lint check is a rule of its own on purpose. As options on `no-restricted-imports` or
`no-restricted-syntax` it was lost: in flat config a later block that names the same rule
replaces its options, and the data-seam rules for screens and `lib/` do exactly that.
`src/lib/security/self-hosted-lint.test.ts` lints with the real config in `src/app/`,
`src/components/` and `src/lib/` to keep it on.

## The policy

`default-src 'self'`, and every kind of file (`script-src`, `style-src`, `img-src`,
`font-src`, `media-src`, `frame-src`, `worker-src`, `object-src`) is limited to this origin
plus `data:` / `blob:` where uploads and previews need them. Inline scripts and styles are
allowed because Next's App Router and next-themes rely on them; nonces would make every page
render dynamically. `'unsafe-eval'` and the HMR websocket are allowed in `next dev` only.

`img-src` also allows the origins in `CSP_IMAGE_ORIGINS` (comma- or space-separated,
read at build time): our own servers' image hosts on another origin, such as where the CMS
keeps page images. Only each http(s) URL's origin is kept, so a path, a typo or a wildcard
never opens images to every site; unset, images come from this app only. List only hosts we
run, never a public CDN. Which host the CMS uses is for engineering to confirm per
deployment.

`connect-src`, the data calls the browser may make, also allows:

| Origin                         | Why                                                                                           | When                                                                                                                               |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `https://ifsc.razorpay.com`    | IFSC → bank and branch on the filing forms (`lib/filing/lookups.ts`, `lib/bulk/reference.ts`) | Always                                                                                                                             |
| `https://api.postalpincode.in` | PIN → district and state, same places                                                         | Always                                                                                                                             |
| FasterFixes API                | The review widget ([feedback-widget.md](../feedback-widget.md))                               | Only when `NEXT_PUBLIC_FASTERFIXES_PROJECT_ID` is set at build time; `NEXT_PUBLIC_FASTERFIXES_API_ORIGIN` or the FasterFixes cloud |

These are data services, not file hosts, and were kept by decision when #44 was done. Moving
the lookups behind our own server, or onto the court's services, is a separate change. To
allow another data origin, add it in `connectOriginsFromEnv` with its reason and a test.

The policy sets no `form-action`, on purpose: Aadhaar e-sign posts a form straight to C-DAC
(`components/esign/post-provider-form.ts`), and `form-action 'self'` would block it. A
`form-action` added later must name C-DAC's origin; `csp.test.ts` fails until it is
updated.

The policy is fixed at build time, like the `NEXT_PUBLIC_*` values it reads.

## Deployments

- **Docker / `next start`**: the app sends the policy itself. Docker takes
  `CSP_IMAGE_ORIGINS` as a build argument (`docker/Dockerfile`); setting it when the
  container starts is too late. The published image (`.github/workflows/docker-publish.yml`) passes the Actions variable `CSP_IMAGE_ORIGINS`: set it as a repository or organisation variable, not an environment one, because the publish job names no environment.
- **Netlify**: set `CSP_IMAGE_ORIGINS` in the site's build environment.
- **Static export** (`STATIC_EXPORT=true`): there is no server to send headers. Set the same
  `Content-Security-Policy` on the web server in front.
- **Netlify previews**: Netlify serves the app from its own CDN. That is hosting, not
  something the code controls; decide per deployment whether previews may run there.
