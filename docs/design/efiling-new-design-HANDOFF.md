# E-filing documents redesign: handoff

Branch `feature/efiling-new-design` · last updated 2026-12-03 · owner: Abhiram (design)

> **Status: experimental.** This branch exists so the PM, design and engineering can try
> the redesign in the real app. It is **not** a merge candidate as it stands. It sits on
> top of `fix/e-filing-changes`, which is still unmerged (see "What this branch contains").

## How to try it

```bash
npm install
npm run dev:sandbox
```

Open http://localhost:3000. Sign-in is the sandbox (any 6-digit code), and all data lives in your browser. Things to try:

| Where                                                          | What to look at                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Filings → start a new S-138 case                               | Opens on a one-time **start screen** ("Add the papers you have"): add what you have, then Continue to filing. It is never shown again for that filing.                                                                                                             |
| Cheque & return memo (or Demand notice, Complainant, Advocate) | The **Documents** panel on the right, open by default. Add, view, replace or remove that section's own documents without leaving the form. Closed, it is an icon with a dot while something is missing.                                                            |
| Sections → **Documents** (step 9)                              | The one screen that holds every document, in the order the court prints them.                                                                                                                                                                                      |
| Sections → **Preview**                                         | Always opens, with no list on top: each card marks what is empty. A floating count ("2 sections left") and **Continue to sign** open one dialog listing what's left, with "Start with …" to walk through it. The Complaint PDF opens even on an incomplete filing. |
| Sections → Sign and oath / Pay fees                            | Locked until everything is in place. Pressing a locked row opens the same what's-left dialog.                                                                                                                                                                      |

Phone (375px) and tablet (768px) are a priority for e-filing; please try both.

## The problem we were solving

The owner's review of the existing flow found that one set of files was handled in **four places**, none of them a home:

1. An upload screen _before_ the form, outside the usual filing frame, with no Sections rail.
2. A "List of documents" table at step 9, with different names, layout and actions.
3. A side panel beside each section that could only view, and whose Replace and Add buttons jumped away to screen 1.
4. A "View uploaded documents" panel that could only view, and listed only what was already uploaded.

The symptoms:

- Every button led somewhere different.
- One document had several names ("Cheque (front side)", "Cheque", "Identity proof (complainant)").
- Empty states stacked on top of each other.
- Replace threw you out of the field you were filling.
- On tablet, the List of documents cut off its Replace and Delete column.

## What changed for users

- **A one-time start screen before the form** (owner and PM, 2026-12-03). A new filing opens on "Add the papers you have", main's upload screen kept with what made it a second home taken away:
  - it is shown only when a filing is created. Nothing links back to it: section panels add and replace in place, and a reopened draft resumes at its last section (a draft left on the start screen resumes at Complainant);
  - it offers what main's upload screen offered, in main's order: one card per cheque, then per notice, then per complainant, then the supporting documents (the proof of debt and the case's other documents) last, each kind under main's heading ("The cheques" …). Cards behave as main's did (owner, 2026-12-03): an icon and title, Remove in the header, and optional documents folded behind "Add optional documents (n)", opening by themselves when one holds a file. A card is not a drop target for several files, since each slot takes one. Nothing has been asked yet, so the power of attorney, the PoA holder's ID card and the reply are offered as optional rows, and a file added to one keeps its row from then on. Names are the Documents step's (the PRD's), so a paper reads the same everywhere;
  - "Add another cheque / notice / complainant" adds that record to the form, as its section's own Add does; removing one asks first. The Documents step still never adds or removes records;
  - no count and no gate: Continue works with nothing added. One photo tip ("flat, upright, in focus, all four corners in view"); the row's own readability warning still speaks when a photo is poor;
  - no Sections rail: the filing's frame, centred, with Back to dashboard and Continue to filing.
  - Old links to the old upload screen (`/upload`) still go to Documents.
- **One Documents screen, at step 9 (where the PRD puts it).**
  - Rows, not a table, in the **same groups and order as the old List of documents**: "Case details" (each cheque and its return memo, then each notice and its proofs and reply, then Proof of debt / liability), then "Complainant N: documents" (ID card, power of attorney, PoA holder ID, Vakalatnama). Each group's other documents sit inside it. The court's printed list follows the same order.
  - Names come from the PRD (§14), numbered only when a record repeats ("Cheque 2"). A single cheque reads "Cheque".
  - Optional and conditional documents follow §14. For example, Proof of delivery is optional, and the reply appears only once a reply was received.
  - One progress count, floating above the footer's right end (on a phone, in the footer's status line). Pressed, it goes to the first document still needed.
  - Each group has its own "Add other document", which asks for a name first because the name prints.
  - Every row leads with a tile: a quiet placeholder while empty, the file's thumbnail once added, so rows line up and nothing shifts when a file lands. A card's body does its main thing (owner, 2026-12-03): an empty, dashed card picks a file anywhere on it; a filled card, edged in white, opens its file, darkening as a whole on hover, with a chevron where the viewer is a step (panel, phone), and Replace and Remove on a bar of their own. Each uploaded row has a **"Natively digital" switch**; the same switch sits in the side panel, and both set one value. (Print numbers were tried on the rows and removed: they only appear in the printed list.)
  - This screen never adds cheques, notices or complainants; those come from their own sections.
- **Every file action happens in place.** Add, replace and remove use the file picker right where you are; nothing navigates away.
- **Each section's side panel lists that section's documents first (option A, owner 2026-12-03).** It is open by default. Closed, it is a slim strip with one icon (no vertical text) and a red dot while a required document is missing; the choice to keep it closed is remembered in the browser.
  - The list stays after a file is added: every record's rows in the list's order (Cheque 1, Cheque 2…), a filled row showing its page as its tile. Changing the record tab scrolls to that record's rows.
  - A row that opens up (a new cheque, the PoA's rows once PoA is Yes) arrives with the focus ring, which fades.
  - Pressing a tile opens the file as a step into the panel: "‹ Documents" in the header, then each document still to add as a dashed "+ name" pill (one press to its file picker), then the viewer as an inset card with its zoom pill, then the file name, Natively digital, Replace and a quiet Remove. A row that arrives while a file is open is marked when you go back.
  - The section's floating pill counts documents with fields ("8 fields, 1 document left"), in the action colour with a list icon and an arrow. Pressed, it marks everything left at once: empty fields and empty required documents both say "Required". The page goes to the first empty field and the panel opens beside it; on a narrow screen the Documents button gets a red ring instead, and the panel opens once no field is left.
  - The collapsed strip and the Documents button show how many required documents are missing. Each record's heading counts its required documents ("0/3"), and the record on screen is marked with a dot. Empty tiles show an upload icon.
  - The Documents step and the start screen keep the one-document viewer with a switcher.
- **"View uploaded documents" is removed.** The section panel and the Documents step cover everything it did.
- **The viewer:**
  - fits the page inside a 24px margin, centred;
  - shows the real zoom %;
  - refits when the panel or window resizes;
  - shows page controls only for multi-page files.
- **The side panel** has one minimum width (360px) and the form never drops below 640px. Without room for both, the panel becomes a strip that opens as a sheet.
- **Preview is never blocked.**
  - It carries no list of what's left: its cards mark what is empty. Continue to sign, the floating count and the locked Sign / Pay fees rows open one dialog listing it, with "Start with …" into the fix walk.
  - The Complaint PDF can be fetched on an incomplete filing.
  - Only **Sign** and **Pay fees** wait for everything to be in place.
- **States on each document row:** uploading, failed with Try again, too large, wrong type, a low-resolution warning (it never blocks), locked while signing (read-only), and scrutiny send-back (only flagged documents editable).

### Product facts this rests on (confirmed by the owner, 2026-12-03)

- **There is no OCR.** Uploading is filing hygiene, plus being able to view a file while typing. The design leaves room so OCR can arrive later without redesigning these screens. It would read inside each section's panel, above the fields it fills.
- **No bulk or multi-file upload in v1.** One file per slot.
- **Preview always opens; only signing and payment need everything** (owner, 2026-11-30 and 2026-12-03).

## For the PM: decisions and open questions

These are also logged in `docs/product/open-questions.md`.

1. **PRD §5 says Preview is gated; the app keeps it open.** It lists what's left and fetches the PDF on an incomplete filing, by owner decision. Does the PRD change?
2. **Upload limits and formats.** The app refuses files over 15 MB and anything but a photo (JPG, PNG, WEBP, HEIC) or PDF. This is a stand-in nobody has confirmed.
3. **Multi-page documents.** Can several phone photos make one document (e.g. a two-page notice)?
4. **"Natively digital."** What it means to a filer, whether the label may carry a definition, and which states turn it on. A new switch, `NATIVELY_DIGITAL` in `lib/filing/config.ts`, stands in for the PRD's `nativelyDigitalColumn`.
5. **Reply to the demand notice (DCM-6).** Is it required once a reply is received? The app keeps it optional.
6. **While signing, documents are locked (as built).** Should edits instead void the signatures (§20.2)?
7. **FIL-06 wording.** The filer-not-on-the-case lines on Preview are placeholders until the PRD's text is used.
8. **Copy.** All new copy is **draft** and needs sign-off. That covers row states, the what's-left dialog ("Start with …", "N sections left"), the panel's "Documents · N missing", the start screen's copy, and the FIL-06 lines; the list is in the commit `6066bb81` and nearby commits. The per-slot hints are today's existing copy, unchanged.

## For design: what to review

- The Documents step and the section panel at 1440, 1280, 768 and 375, light and dark.
- **Known rough edges:**
  - On phone, a filled row is tall (about 180px) and Replace sits on its own line.
  - The phone footer still stacks the count line, Continue and Back.
  - The floating count sits over the form's bottom-right corner from tablet up; the form scrolls clear of it at the end, but it can cover a field mid-scroll. It is on trial against a footer count.
  - The missing dot on the closed panel is red as asked; red elsewhere means failed or unread, so it may want the brand colour instead.
  - A switched-on "Natively digital" fills teal (the DS Switch default), so a list with many on shows several teal tracks against the DS "one teal action per view" rule. That is a question for the DS, not a local fix.
  - Scrutiny send-back replaces files from the queue card, not on the row, and the officer's note isn't on the row.
- **Not yet checked on the render:** dark mode, tablet, locked and send-back states, file refusals, and panel resizing.
- **A fallback is held in reserve** in case the structure can't change yet: keep the upload screen, but only as a one-time onboarding that's never returned to, with the List of documents as the one place afterwards.

## For engineering: implications

**Data and backend.**

- No change to the backend API or the filing data contract. Files still live in `draft.intake` slots, with the list rows mirroring them; there is no migration.
- The links that tie documents to participants and evidence (`lib/filing/case-documents.ts`) are untouched. The backend case is still created by NewFiling (`startDraft`), not by any upload step.

**Step order.**

- New and migrated drafts start on Complainant. "upload" left the walk but stays in `StepId`, because stored drafts and scrutiny defects still carry it.
- `getStep`/`stepHref` send it to Documents, and `/filings/<id>/upload` redirects there.
- Scrutiny defects recorded against "upload" now show on Documents.

**New shared logic** (each with tests):

- `lib/filing/document-checklist.ts`: the checklist in print order, with names and conditions.
- `lib/filing/whats-left.ts`: what's left before signing.
- `lib/filing/complaint-pdf.ts`: tells a backend refusal apart from a failure.
- `documentsLocked`.
- `filerUnrelated`: FIL-06. An advocate whose bar number, or a litigant/PoA holder whose mobile, is no longer on the case. Clerks are never flagged.

**Preview's PDF** is now requested on an incomplete draft. If the backend refuses to render it, the screen says so with no retry loop. Please confirm what the real endpoint does with an incomplete case.

**Needs an engineering decision:**

- **Proof of reasons for delay (DCM-8)** has no upload slot. Adding one needs a new entry in the document-type map in `lib/filing/data/cases-api.ts`, so it was left out.
- **Proof of debt (DCM-7)** is still sent as `PROOF_OF_TRANSACTION`, not `PROOF_OF_DEBT`. Which is right?

**Removed:**

- `upload-section.tsx`, `upload/document-card.tsx` and `upload/slot-row.tsx`;
- `documents-panel.tsx` and the "View uploaded documents" sidebar row and its context;
- their messages.

`lib/bulk` (bulk filing) is untouched.

**CI:** `npm run check:data-moves` fails on `lib/filing/sample-drafts.ts`, a frozen old store. That failure is inherited from `fix/e-filing-changes`, and this branch doesn't touch the file. Format, lint, typecheck and 1,870 unit tests pass.

## What this branch contains

- **30 commits from `fix/e-filing-changes`** (unmerged, PR pending into `fe-design` on dristi-fe-develop). Highlights:
  - **C-DAC e-sign edge cases.** Returning from C-DAC opens the signing window on what happened (unfinished, failed, expired, pending, not recorded). Try again resends the same attempt, and there is a sandbox path through C-DAC's page.
  - **Contract additions:**
    - `esign.retrySigning(transactionId)`, mapped to the backend's `/esign/transactions/{id}/_retry/`; `http.ts` is not wired yet;
    - `"cancel"` as a sandbox signing outcome;
    - optional `sign.esignAttempt` on the draft.
  - **Preview and Sign locking.** Preview lists what's left; Sign is locked until complete.
  - **The source panel's viewer:** canvas, zoom and pan, every page, the resizable rail.
- **15 redesign commits on top**, from `88aa7b14` (start drafts on Complainant) to `35964f4c`.

## Where the reasoning lives

The full critique, the PRD check, the direction and the HTML mockups were worked out on 2026-12-03. They sit in the owner's local, git-ignored `docs/design/explorations/documents-rethink/`. Ask Abhiram for them if you need more than this summary.
