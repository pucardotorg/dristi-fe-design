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

- **The complaint PDF leads the screen** as a file card: "Complaint PDF · Unsigned copy"
  with a filled **Download** button (owner, 2026-12-10, after a review by Anshumanth: a
  filer could read screen 1 as information, click through, and reach the upload with no
  way to get the copy). The button drops to outline once the PDF is downloaded in this
  window. It downloads `getComplaintPdf` for the case; a draft with no backend case yet
  prints the page instead, and the button says **Print**. Not connected yet and failed
  show under the card. This card replaced the illustration.
- Title, then the list of everyone whose hand signature must be on the PDF: each
  complainant, or their PoA holder or authorised representative (`SIG-03`), and the
  advocate on record. Plain rows, no warning banner: it is the step, not an alert.
- A "Who signs" card with the count of signatures.
- Each complainant row (the people `phoneConfirmers()` returns) shows the number the OTP
  goes to as `•••• 0000`. **A row with no number takes it inline**: a mobile field that
  saves to that person's record in the draft (complainant, PoA holder or representative,
  whichever `phoneConfirmers()` reads), with the Complainant section's own validation.
  Changing a number later still voids that person's confirmation (`phoneConfirmed`).
- Primary: **It's signed — send the OTP** ("…send the OTPs" with more than one; "It's
  signed — continue" when no OTP is owed). It names the checkpoint, because pressing it
  texts the complainants: it is not a "next". Disabled until every row has a number; the
  missing rows are what say why. It is not gated on the download: the filer may have
  printed the copy earlier.
- Secondary: **Choose another way** (back to e-signing), as today.

### 2. Upload and confirm

- A neutral notice: "OTP sent to Ragini Thakkar." ("An OTP has been sent to each of the N
  people below." when there are several). Not a warning. The number is on each row.
- The complaint PDF again, quiet (no fill, a ghost **Download**), right above the upload
  area: the copy going out next to the copy coming back, and a way back to it for anyone
  who skipped screen 1.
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
onto the filer's screen. Each complainant (or PoA holder or representative) records the
oath on their own device, through the SMS link or their pending task (`OTH-3`, §18.3), as
before. This matches the PRD, so there is no conflict to raise.

**The oath link goes out with the OTP** (owner, same day). Scanning and uploading take
minutes; the complainant, at the desk with their phone, records the oath in that time, so
the court fee is often open the moment the copy is submitted.

- Screen 1: the row reads "OTP and oath link to •••• 0000" (just "OTP to" once their oath
  is in). No extra paragraph: the row carries it.
- Screen 2: the notice reads "OTP and oath link sent to {name}." A row whose oath is in
  shows "•••• 0000 · Oath recorded" beside "Confirmed". Submit never waits on an oath.
- After Submit, an oath still to come is "Oath pending" on the roster, and the outcome
  says "{name} has a link by SMS to record their oath. The court fee opens once it is in."
- A filer who is also a complainant gets no link: they take their oath here after the
  upload (**I'll take it later** / **Continue to the oath**, as on the e-sign path).
- The Sign step lists anyone with an oath link out (reminder, sandbox links) from the
  moment it is sent.
- `/sign` on paper offers only the oath, titled "You have been asked to take your oath".
  Its old confirm-by-OTP stage is removed.
- Two SMS, sent together: the OTP and the link. Indian SMS rules (TRAI DLT) keep OTP
  messages to their own templates, so the link should not ride inside the OTP message.
  Engineering to confirm.
- Switching back to e-signing keeps a recorded oath: it affirms the complaint's contents,
  which have not changed. Editing the case already clears oaths (`discardSignatures`).

## Illustration

Removed on 2026-12-10: the complaint file card took its place on screen 1. Kept for the
record:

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
- `sendSigningOtp` sends the oath link with the OTP where the state has an oath (its
  contract comment says so); against the backend both are "not connected yet".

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
