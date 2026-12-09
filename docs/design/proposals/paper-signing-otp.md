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
manages a link any more.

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
  confirmed (with its oath, where the state has one).
- Back returns to screen 1 without losing the file.

### Oath (states with `oathRequired`: Gujarat)

**Owner decision, 2026-12-09:** the oath is recorded in this window, right after the OTP,
with the complainant (or PoA holder or representative) at the advocate's desk, using the
existing `OathCapture`. The window moves to it as soon as that person's OTP is right; Back
returns to the upload and the row then offers **Record the oath**. A confirmation is
complete only with its oath (`OTH-3` `[DERIVED]`), so Submit waits for both.

**Conflict to raise with the PM:** `OTH-3` and §18.3, both `[OWNER]` in the PRD, say the
oath is recorded on the person's **own device**, through the SMS link, **not** on the
uploader's screen. This brief departs from that. The PRD-compliant alternative is to keep
the SMS link for the oath only, with a row status ("Oath pending") on screen 2. Build the
owner's version; the PR names the departure.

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
- The Sign step behind the window no longer offers "Send a reminder" or the sandbox "open
  their link" on paper: nobody acts anywhere else.

- Sandbox: Send OTP writes nothing outside the draft; any 6 digits confirms. A hint saying
  so shows only when `IS_SANDBOX`.
- Backend: no endpoint sends or checks this OTP yet. Against the backend, Send OTP shows
  "not connected yet" (`isNotIntegratedError`) and the copy never says an SMS went out.
- Removed: "Sandbox: open their link", "Resend link", and the paragraph about links. The
  `/sign` link screen stays for e-signing; this window no longer points to it.
- The SMS text (case named, "share only if you signed this complaint") is backend copy in
  the Notifications table. Engineering and PM own it; the PR asks for it.

## Not in scope

The e-signing stages, the fallback reason (`SIG-10`), the advocate's own signature, and
`Q-9` (a complainant's own number when a PoA holder signs).
