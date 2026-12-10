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

**Redesign, 2026-12-10** (owner, after Anshumanth's review and a heuristic pass): the
OTP's purpose is said on screen, the PDF is a download action on both screens (never a
file row, which read as a copy already uploaded), and the OTP is sent from its row on
screen 2, not from screen 1's footer. Both screens carry the DS stepper (Get it signed ·
Upload and confirm, plus Oath when the filer owes one), as the e-sign path does.

### 1. Get it signed

- **Download complaint PDF**, full width, filled until it has been used in this window,
  then outline. It downloads `getComplaintPdf` for the case; a draft with no backend case
  (the seeded sandbox samples, batch drafts) prints the page and says **Print the
  complaint**. Not connected yet and failed show under it. Not gated: the filer may have
  printed it earlier.
- **Who signs**, with one line that says why the complainants get an OTP and the filer
  does not (`SIG-05`) and that it comes at the upload: "After you upload, {name} confirms
  the signature is theirs with an OTP sent to their phone." The copy never says "verify
  identity": an OTP proves the number on record, not who holds it.
- Rows: each complainant, or their PoA holder or authorised representative (`SIG-03`),
  then the advocate on record. The person at the keyboard is marked **You**. A
  complainant row shows where the OTP goes, `•••• 0000`. **A row with no number takes it
  inline** (the Complainant section's validation); changing a number later still voids
  that person's confirmation (`phoneConfirmed`). The signature count is gone.
- Primary: **Continue to upload**, disabled until every row has a number (the missing
  rows say why). **Nothing is sent from this screen**, so a click-through texts nobody and
  Back never sends twice.
- Secondary: **Choose another way** (back to e-signing).

### 2. Upload and confirm

- The upload area: drop zone, then the chosen file with Replace. Same formats and size.
  Under it, a link: **Download complaint PDF**, for anyone who skipped screen 1.
- **Confirm the complainant** ("Confirm each complainant" with several): "Send the OTP when
  {name} is ready to read it out. It confirms the signature is theirs."
- Each row has its own **Send OTP**. It sends the OTP, and the oath link where one is due.
  The boxes then open and take the focus, with "OTP and oath link sent at 11:38 AM" under
  them, and **Resend OTP** at the row's right ("…sent again at …" after a resend). Sending
  at the row keeps the OTP fresh: sent from screen 1, it aged through the scan and the
  upload. How long an OTP stays valid is not decided (open question), so there is no
  countdown.
- Each OTP is checked as its sixth digit goes in: no Confirm button. A right one turns the
  row to "Confirmed"; a wrong or expired one is a field error on that row. OTP boxes are
  44px.
- Primary: **Submit signed complaint**, always enabled. Pressed with something missing,
  it says what (DS refusal pattern, `feedback-states`): "Add the signed complaint." on the
  drop zone, and "Send the OTP, then enter it." or "Enter the OTP." on each open row. The
  first missing thing takes the focus. Sending a row's OTP clears its error. It never
  waits on an oath.
- Back returns to screen 1 without losing the file or the OTPs sent.

The Sign step's own "Print or save as PDF" beside the complaint is **Download complaint
PDF** too (a toast if not connected or failed: it is the page, not a dialog). The
receipt's print buttons after filing still print: they print the receipt.

### Oath (states with `oathRequired`: Gujarat)

**Owner decision, 2026-12-10** (replaces the desk oath of 2026-12-09): only the OTP moves
onto the filer's screen. Each complainant (or PoA holder or representative) records the
oath on their own device, through the SMS link or their pending task (`OTH-3`, §18.3), as
before. This matches the PRD, so there is no conflict to raise.

**The oath link goes out with the OTP** (owner, same day), from the complainant's row on
screen 2. Sent before the scan is uploaded, the complainant records the oath on their own
phone while the filer finishes, so the court fee is often open the moment the copy is
submitted.

- Screen 1: the row reads "OTP and oath link to •••• 0000" (just "OTP to" once their oath
  is in). No extra paragraph: the row carries it.
- Screen 2: the row reads "OTP and oath link sent at {time}" once sent. A row whose oath
  is in shows "•••• 0000 · Oath recorded" beside "Confirmed". Submit never waits on an
  oath.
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

Removed on 2026-12-10: the download action took its place on screen 1. Kept for the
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
