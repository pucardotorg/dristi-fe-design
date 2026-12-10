# Paper signing: upload and confirm by OTP (brief)

**Date:** 2026-12-09 · **Status:** built on `feature/paper-signing-otp`; sandbox render checked
**Source:** `efiling.md` v50.59 (PRDs, `pucardotorg/dristi-be`, branch `prds`): `SIG-05`,
`SIG-08`, `SIG-11` (§18.3), `OTH-2`, `OTH-3`; owner review of the current window, 2026-12-09.
**Replaces:** the `paper` stage of `components/filing/sign-flow-dialog.tsx`.

## Why

The current window stacks a warning, the drop zone, format help, a confirm-by-link card and
a print link with equal weight. The download comes first in real life but sits last, as a
footnote. "Add number" closes the window and sends the filer to the Complainant section,
losing the upload. The link-to-another-device model needs a paragraph of copy to explain.

`SIG-05` (v50.51, 2026-12-04) already moves the OTP onto the uploader's screen: each
complainant gets an OTP by SMS and the filer types it in. Nothing in this window opens or
manages a link for the OTP any more; the oath keeps its link (see Oath).

## Flow

Two screens in the same staged window, moving forward with the window's usual motion. No
second modal.

### 1. Get it signed

- Small illustration at the top, in the bulk filing language (see Illustration).
- Title, then the list of everyone whose hand signature must be on the PDF: each
  complainant, or their PoA holder or authorised representative (`SIG-03`), and the
  advocate on record. Plain rows, no warning banner: it is the step, not an alert.
- A large outline **Print or save as PDF** button (the print action, which also saves the
  PDF). It stays outline: the one teal action in the view is Send.
- A "Who signs" card with the count of signatures.
- Each complainant row (the people `phoneConfirmers()` returns) shows the number the OTP
  goes to as `•••• 0000`. **A row with no number takes it inline**: a mobile field that
  saves to that person's record in the draft (complainant, PoA holder or representative,
  whichever `phoneConfirmers()` reads), with the Complainant section's own validation.
  Changing a number later still voids that person's confirmation (`phoneConfirmed`).
- Primary: **Send OTP and upload** ("Send OTPs and upload" with more than one complainant).
  Disabled until every row has a number; the missing rows are what say why.
- Secondary: **Choose another way** (back to e-signing), as today.

### 2. Upload and confirm

- A neutral notice: "OTP sent to Ragini Thakkar." ("An OTP has been sent to each of the N
  people below." when there are several). Not a warning. The number is on each row.
- The upload area: drop zone, then the chosen file with Replace. Same formats and size.
- **Enter the OTP**: one 6-digit field per complainant, labelled with their name and
  `•••• 0000`, with **Resend OTP** at the row's right. Scanning and uploading take
  minutes, so expiry is the normal case.
- Each OTP is checked as its sixth digit goes in: no Confirm button. A right one turns the
  row to "Confirmed"; a wrong or expired one is a field error on that row; the file stays.
- Primary: **Submit signed complaint**, enabled once the file is in and every row is
  confirmed. It does not wait on any oath.
- Back returns to screen 1 without losing the file.

### Oath (states with `oathRequired`: Gujarat)

**Owner decision, 2026-12-10** (replaces the desk oath of 2026-12-09): only the OTP moves
onto the filer's screen. The oath stays as it was: each complainant (or PoA holder or
representative) records it on their own device, through the SMS link or their pending
task (`OTH-3`, §18.3). This matches the PRD, so there is no conflict to raise.

- The window never records another person's oath. An OTP row ends at "Confirmed".
- On **Submit signed complaint** each complainant not at the keyboard gets their oath link.
  The outcome says so: "{name} gets a link by SMS to record their oath. The court fee
  opens once it is in." (or "Each complainant gets…" for several). The roster shows
  "Oath pending" on those rows.
- A filer who is also a complainant takes their own oath straight after: the outcome's
  footer is **I'll take it later** / **Continue to the oath**, as on the e-sign path.
- The Sign step offers the reminder and the sandbox links again once the copy is in, for
  the oaths only. Before the upload it offers none: nobody acts by link then.
- The link screen (`/sign`) already opens on the oath for a complainant whose OTP is in;
  its confirm-by-OTP stage is now reached only by drafts from before this change.

## Illustration

Bulk filing draws its pictures in code, not image files: hairline paper on a tinted
panel, text as placeholder bars (`components/bulk/format-choice.tsx` `SheetArt`,
`components/bulk/check-art.tsx`). They live on `feature/bulk-edit-2` and `design/main`,
not on `main`. For this window: one drawn complaint, its signature lines marked, in that
language. Screen 1 only, small, with no meaning that depends on it (`aria-hidden`).

## Data

- Contract (`CaseFilingRepository`, listed under "Contract changes" in the PR):
  `sendSigningOtp(caseId, signatoryId)` and `verifySigningOtp(caseId, signatoryId, otp)`,
  `signatoryId` being the complainant-side slot (`sig-c-…`). Both refuse a case that is not
  frozen for signing. A draft with no backend case (a sample) confirms locally.
- A number added in the window writes to the field the Complainant section edits. Against
  the backend the case is frozen at this point, so the number cannot reach the case; a
  missing number should be caught before signing (`validateCase`). Engineering to decide.
- The Sign step behind the window offers "Send a reminder" and the sandbox "open their
  link" on paper only once the signed copy is in, for the oaths still owed.

- Sandbox: Send OTP writes nothing outside the draft; any 6 digits confirms. A hint saying
  so shows only when `IS_SANDBOX`.
- Backend: no endpoint sends or checks this OTP yet. Against the backend, Send OTP shows
  "not connected yet" (`isNotIntegratedError`) and the copy never says an SMS went out.
- Removed from this window: "Sandbox: open their link", "Resend link", and the paragraph
  about links. The `/sign` link screen stays for e-signing and for the paper oath.
- The SMS text (case named, "share only if you signed this complaint") is backend copy in
  the Notifications table. Engineering and PM own it; the PR asks for it.

## Not in scope

The e-signing stages, the fallback reason (`SIG-10`), the advocate's own signature, and
`Q-9` (a complainant's own number when a PoA holder signs).
