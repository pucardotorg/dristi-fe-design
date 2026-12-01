<!--
fe-design → main: brings the design work collected on the `fe-design` branch into main.
Open it from the compare URL with ?template=design-sync.md, base `main`, compare `fe-design`.
Tag the developer who will take it forward on the first line: they own it from here
(review, integration, merge).
-->

**Developer taking this forward:** @

## What's in it

The screens, flows and fixes this brings over, one line each, with the commit or earlier PR where it helps.

## Needs engineering

- **Contract changes:** new methods and fields in `lib/<feature>/data/repository.ts` or `types.ts` that need `http.ts` work, or "None". Anything renamed, removed or retyped is listed as breaking.
- **New dependencies or config:** `package.json`, `next.config`, env vars, or "None".
- **Open questions:** product rules chosen as a stopgap and added to `docs/product/open-questions.md`, or "None".

## Screenshots

Before/after for changed screens, including a phone-width view.

## Checklist

- [ ] `fe-design` has the latest `main` merged in, and CI on `fe-design` is green.
- [ ] Tested in the running app (`npm run dev:sandbox`).
