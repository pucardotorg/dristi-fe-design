# Open questions (product lens)

These docs intentionally stay on the **domain / reference** side of the line. The items
below are **not answered** by the product docs or the domain snapshot. Do not invent answers
in orientation docs until PUCAR confirms them.

## Users and personas

- Who logs into DRISTI in each state deployment?
- Which domain actors are in-product users vs external counterparts?
- Are primary users advocates, court staff, institutional filers, litigants, or a mix?
- How does that differ between Kerala (individual / low volume) and Gujarat (bulk institutional)?

## Product journeys and scope

- Which national §138 stages are in-product workflows vs off-platform / integrated systems?
- What is v1 scope per state (filing only, full trial support, bulk ops, etc.)?
- How does DRISTI sit relative to CIS, eCourts, NJDG, NSTEP for each role?
- Joining a case, shared vakalatnama: the first advocate names and pays for the others,
  who are recognised and let in without paying. If an advocate is added by mistake, how
  is their access undone? An accept-the-invite step and removal before acceptance were
  suggested and deferred (owner, 2026-10-13); today the only route is a support ticket.
- Filing drafts: where should a draft's working copy live once the backend can hold it?
  Today it stays in the filer's browser in every build, while each step saves to the
  backend case. A draft does not follow the filer to another device, and clearing the
  browser's data loses it while its backend case remains. Options and the questions for
  the backend team are tracked in issue #52.
- Filing Preview on an incomplete filing: the e-filing PRD (§5 Gating, §16) opens Preview
  only once every mandatory field is filled, so the complaint PDF is never rendered from
  incomplete data. The app keeps Preview open (owner, 2026-11-30): its summary is drawn
  from the draft and lists what is left (missing fields, missing documents, and whether
  the filer is on the case, `FIL-06`), and its Complaint PDF is fetched on an incomplete
  filing too, with blanks printed as they are (owner, 2026-12-03). Only signing and
  paying need everything in place: Sign stays locked until the filing is complete
  (issue #82). Does the PM accept this, or should the PRD change?
- E-filing documents (owner direction, 2026-12-03): upload limits and formats (the app
  refuses files over 15 MB and anything but a photo or a PDF, a stand-in nobody has
  confirmed); whether several photos can make one document; what "natively digital"
  means to a filer and whether the label may carry a definition, and which states turn
  it on (`nativelyDigitalColumn`); whether the reply (`DCM-6`) is required once a reply
  is received (the app keeps it optional); and while signing, whether documents lock (as
  built) or edits void the signatures (§20.2). Proof of reasons for delay (`DCM-8`) has
  no upload slot yet, so the Documents step cannot ask for it. `FIL-06`'s wording on
  Preview is a placeholder until the PRD's text is used.
- Filing drafts, where the filer is: the step they were last on, the steps they have
  opened and the notices they have dismissed are kept in this browser's localStorage, one
  key per draft (issue #79). Discarding a draft in this browser removes its key; nothing
  else does: a filed draft, or one discarded on another device, keeps its key, and no key
  expires. How long should this be kept, and should it be cleared when the filing leaves
  the draft stage? Another device starts from the first step, with no ticks and nothing
  dismissed.
- Paper signing, the complainant's OTP (`SIG-05`): how long does it stay valid, and how
  often can it be resent? The PRD does not say. The upload screen sends it from the
  complainant's row when they are ready to read it out, shows when it was sent and offers
  Resend, but shows no countdown until the backend sets a validity (2026-12-10).
- Paper signing, a confirmation's scope (`SIG-05`): does the OTP confirm the signature on
  one uploaded copy, or the person, for any copy? The window assumes the copy: replacing
  it clears every confirmation, and none is taken before a copy is attached. The backend
  would need to record which copy each confirmation was made on.

## Registration send-back correction screen (REF-02 / SCR-08)

- **"Show full filing" toggle in mode="ALL".** When a case is returned at Registration the
  entire filing is open for editing — there is no "flagged only" vs "full" distinction. The
  current correction screen still shows the toggle, implying the advocate can switch to a
  partial view that does not exist. Should the toggle be hidden when `mode = "ALL"`, or
  does it serve a purpose here (e.g. reviewing what changed)?

- **Right-side "Corrections" panel in mode="ALL".** The panel normally tracks per-flag
  progress (N of M done). With no individual flags it shows "0 of 0 done / All 0
  corrected." — accurate but misleading, since the backend (`E09012`) still requires at
  least one field change before it accepts the resubmission. Options:
  - Replace the queue with the judge's overall comment + the submit button only.
  - Keep the queue but show the judge's comment above it and suppress the "All 0 corrected"
    banner.
  - Leave as-is (current state).
    Needs a product / design decision before implementation.

## Scrutiny review (detail integration)

- **No endpoint serves a document's content yet.** `GET /scrutiny/{case_id}/` names a
  filing's bundle documents (`document_id`, `poor_scan`) and the field each was read from,
  but the backend has no route that returns an uploaded document's bytes, and the document
  metadata carries no file or download URL. (The filing screens preview uploads from a
  copy in the uploader's own browser — IndexedDB — which the scrutiny officer, a different
  person on a different machine, does not have.) Smallest reasonable choice, pending a
  backend decision: the scrutiny workbench shows what the detail payload carries (header,
  fields, bundle list, checklist) and the document viewer says "preview not available yet"
  where there is no content. The real viewer (scans, read regions, poor-scan warnings)
  needs either a `GET` that streams a document by id or a signed/download URL on the
  document metadata — to confirm with the backend team.
- **The detail's field view is only the §138 date facts.** The backend's
  `scrutiny/ports.py` `fields()` builds its catalogue solely from cheque / return-memo /
  legal-demand-notice evidence dates plus jurisdiction & limitation dates (`CHQ`/`LDN`/
  `JUR`) — it emits **no** Litigant/Advocate/Accused (Parties), Prayer, Witnesses or
  Documents (`DCM`) field sections, even when the case has complainant/accused
  participants (confirmed against a real `UNDER_SCRUTINY` case: catalogue `{CHQ, LDN, JUR}`
  only, yet 2 participants exist). So against the backend:
  - **Case details** is built from the `CHQ`/`LDN`/`JUR` fields.
  - **Evidence › Documents** is built from the detail's `bundle` (every case document),
    not from a field section — each row links to its bundle page.
  - **Parties** and **Affidavit** have no source in the response (only `case.parties`, a
    `"A v. B"` string; no affidavit field, bundle item or `case` key), so those tabs do
    not appear. Surfacing Parties from `CaseParticipant`, and the generated affidavit in
    the bundle (spec 0024), is a backend change — tracked in the backend note. The sandbox
    still shows all four tabs from the full e-filing draft.
- **The detail payload omits header fields the queue row carries** — case type, stage, the
  holding officer, the reason and age — and gives the parties as one `"A v. B"` string
  rather than a structured complainant/accused. The backend-built case leaves these empty
  for now; whether the detail should grow them (or the screen should read them from the
  queue row) is open.
- **Flagging and send-back are wired; forward, register and re-scrutiny are not yet.**
  The officer's flags now persist as they are raised (`POST /scrutiny/{id}/flags/`, with
  the composer's "Save both" mapping to the backend's `document_issue`), an edit or a
  withdrawal reaches the backend, and "Send back to advocate" raises every draft and sends
  the case to the filer (`POST …/send-back`, guarded by the detail's `workflow_version` as
  `If-Match`; a stale case asks the officer to reload). Reopening a case shows the drafts
  already on the round. Still deferred to later slices: Forward and Register (they still
  settle in the UI without a backend call), the re-scrutiny "accept / raise again" path
  against carried flags, and any UI for the detail's advisory `alerts`. The sandbox mirrors
  the write path in memory for `npm run dev:sandbox`.
  - Small product decision, pending confirmation: the officer **claims the case on their
    first flag** (the workbench calls `start` lazily before the first draft), not on merely
    opening it — so reading a file does not take it off another officer's desk. The
    backend's `start` is idempotent, so this is safe to repeat.
  - Known edge: a document issue _added while editing_ an already-saved field flag is
    posted as its own document flag (the backend's "Save both" links the two only when both
    are drafted together), so after a reload that pair shows unlinked. Raising both at once
    links them correctly.

## E-filing field rules

- **Which characters a name, place and street may hold** (`lib/filing/field-rules.ts`,
  2026-12-22, smallest reasonable choice pending PUCAR's confirmation). A person's name:
  letters of any script, spaces and `. ' -`. City / town: letters, spaces and
  `. , ' - ( )`. Address line: letters, digits, spaces and `, . / - # ' & ( )`. A value
  outside these shows an error under the field and keeps the step from counting as
  complete, so Sign stays locked; it is still saved with the draft (as every step saves
  partial work). Continue is never disabled for it: pressed, it opens the party with the
  error and scrolls to and focuses the first field showing one (owner, 2026-12-23). Company
  names, designations and districts are not checked. Ages take up to 3 digits.
- **Emails are checked for shape only** (`x@y.z`). A malformed one is shown under its field,
  left out of the save as a malformed mobile already is, and does not count as a way to
  reach the accused.

## Evidence still needed

- Confirmed product requirements / JTBD from PUCAR (not only statutory Requirements).
- Which practice-note observations ([domain/practice-notes.md](domain/practice-notes.md))
  are in scope to design for vs background context only.

When answers exist, add a `docs/product/` layer (e.g. personas, journeys) rather than
folding assumptions into `domain/`.
