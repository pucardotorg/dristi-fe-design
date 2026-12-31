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
- PSS Act summons: what does the paper name where a cheque summons gives the cheque number
  and date? Until this is decided it states the Act and the amount only. The walkthrough
  leaves out five help answers that explain cheque law (the first hearing's questions, the
  cost of settling early, defences, who proves what, how long it takes) until the legal
  team supplies the PSS versions.
- Filing drafts: where should a draft's working copy live once the backend can hold it?
  Today it stays in the filer's browser in every build, while each step saves to the
  backend case. A draft does not follow the filer to another device, and clearing the
  browser's data loses it while its backend case remains. Options and the questions for
  the backend team are tracked in issue #52.
- Joining a case, wrong access codes: the join windows now say when a code does not match, but
  the PRD does not say how many wrong tries are allowed or what happens after. The design
  allows any number. Also undecided: what an advocate sees after closing a payment the bank
  has not confirmed. The case is recorded as joined but unpaid, as Pay later does.
- Case access code on the case page: the lead designer asked that a case's parties and the
  advocates on its vakalatnama see the code, hidden until shown and copyable, and that
  office staff and the court do not (2026-12-07). Not yet known: whether the backend gives
  the code to them, whether one code serves the whole case or each side has its own, and
  when a case first gets one. The design assumes one code per case, as the join flow does
  (JOIN-13), and shows the card only when the case has a code.
- Service outages (Settings → Integrations): the banner names another way to do the job
  where the app has one (owner, 2026-12-07). It tells people to use the SMS OTP while email
  is down, and the email OTP while SMS is down, assuming sign-in sends the OTP both ways:
  is that true? e-Payment and iCoPS name no other way. Is there one the banner should name
  (paying at the court counter, serving summons on paper)?
- SMS and email updates (Settings → Preferences): turning one off now asks first and says
  "Hearing and court updates will no longer be sent by SMS" (stakeholder review, 9 Dec
  2026). Which messages actually stop? Summons, notices and OTPs may have to go out
  regardless; if so, the warning should name only what stops. Draft copy until answered.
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
- E-filing payment that fails or stays pending: the PRD leaves failure, timeout and
  reconciliation to engineering (`efiling.md` §19.4, §21). The front end uses these draft
  rules until they are confirmed. Failed: the window opens on "Payment didn't go through. If any amount was debited, it will be refunded. You can try again.", and Try again returns to the bill. It does not promise nothing was taken: e-GRAS sometimes debits and refunds later (engineering, 9 Dec). When
  the gateway gives a reason (the payment's `failure_message`), it is shown as given, under
  "Reason"; it is the provider's text and is not translated. Cancelled (the payer backed out on the bank's
  page): told the same as failed. e-GRAS does not report a cancel; the backend's
  `CANCELLED` comes only from Dristi's own cancel call, so in practice a cancel stays
  pending. No internet (the app cannot reach our server): "Couldn't connect. Check your
  internet connection and try again. No money was debited.", with Try again. Gateway down
  (E06015, our server cannot reach e-GRAS; the payer's connection is fine): "Payment
  service isn't available right now. No money was debited. Try again in a few minutes.",
  with Try again. If only a status check gets no answer, the pending window stays and
  says which of the two it was, in place.
  Refused (E06014: the gateway rejected the request over our own setup, such as department
  codes, scheme mapping or the amount; also the server returning no bank page, or a bank
  page address we cannot trust): "Payment couldn't be started. No money was debited. Try
  again later, or contact support if it keeps happening.", with no reason line (the reason
  is technical) and Contact support instead of Try again, since a retry fails the same way
  until the backend is fixed. Open: the backend also saves a refusal as a `FAILED` payment
  with e-GRAS's technical message as its reason, so a reopened attempt would read "Payment
  didn't go through" with that message under Reason. Engineering is asking which
  `failure_code` a refusal carries, so it can be shown as refused instead (9 Dec). Open: whether e-GRAS ever turns a cancelled payment into
  failed, and after how long; until it does, the payer sees pending and cannot pay again. Pending: the draft keeps the attempt (reference,
  amount, last checked), Pay stays closed so the fee cannot be taken twice, and the filer
  can only check its status. Paid but not filed (the gateway confirmed the payment, but
  the backend could not send the case to scrutiny, for example its court-routing rules are
  missing): told as "Payment received, case not filed yet", info, with the facts, Check again and a link to
  Support. The copy promises nothing automatic, because the backend retries the filing
  only about three times, within minutes of the payment (`notify_payment_completed`,
  `max_retries=3`); after that only `submit-for-scrutiny` (what Check again calls) files
  it. The filing date stays the payment's time either way (`_settled_at`). Pay stays
  closed, and the Pending payment tab shows the row as paid, outside bulk payment. Open:
  how long a payment may stay pending before the gateway
  calls it failed; whether the filer can edit or delete the draft while it is pending;
  whether the payment-pending notification (batch 17) also covers this case; and the
  copy, which needs PM sign-off.
- Sessions and inactivity: should a signed-in session end after a period of inactivity,
  and after how long, per role (citizen, court staff)? The backend sets no idle limit
  today, so a session lasts as long as its cookie. The app shows "Your session has ended"
  only once the backend refuses a call. A warning before expiry ("Still there?", the DS
  `SessionTimeout`) needs that limit and a way to extend the session, neither of which
  exists yet.
- Filing drafts, where the filer is: the step they were last on, the steps they have
  opened and the notices they have dismissed are kept in this browser's localStorage, one
  key per draft (issue #79). Discarding a draft in this browser removes its key; nothing
  else does: a filed draft, or one discarded on another device, keeps its key, and no key
  expires. How long should this be kept, and should it be cleared when the filing leaves
  the draft stage? Another device starts from the first step, with no ticks and nothing
  dismissed.
- Case stages and outcomes: the app has 7 stages (Scrutiny to Reserved for judgment) and
  shows Compounded as an outcome. The Case Lifecycle PRD (dristi-be `case-lifecycle.md`)
  has 17 primary stages and lists Settled, Transferred and Abated, with no Compounded.
  View Case now shows a closed case as Post-Judgement or Post-Disposal with its outcome
  beside it (2026-12-10), counting Compounded as Post-Disposal. Should Compounded read as
  Settled, and should the full stage list be aligned now? Asked of the PM.
- Which courts leave out the one-PDF case file download (case-file.md CFL-15 lets a court
  choose)? No state has said. The prototype turns it off for Punjab & Haryana only so both
  ways can be shown (`caseFileSinglePdf` in `lib/court/profiles.ts`, 2026-12-10); that
  is not a decision about the state.

- Process management (feature/process-management-edit, iteration 6). Choices made so the
  screen could be built, each the smallest that fits; confirm or correct:
  - **Errored processes that a resend cannot fix.** `DSP-11` allows resending any errored
    process but does not separate a wrong number or unknown station from a timeout. The
    sandbox lets both be resent; a wrong destination fails again. How it gets fixed (a
    fresh order, an edit) is open.
  - **The Post officer seat.** Its roles cover e-Post only (court-roles §3), which is
    post-launch (process.md §13.1), so it holds nothing on this screen. The rail still
    shows it the row; should the seat exist at launch?
  - **Envelopes one at a time or in stacks** at the counter: the screen offers both
    (type-and-Enter, and ticking rows).
  - **Delivery words**: process.md says Delivered / Not delivered; warrants, proclamations
    and attachments use Executed / Not executed. The screen uses both by type.
  - **Fee due pill.** process.md §15 lists a view of processes waiting for their court fee
    as a future enhancement; the screen has it now as its own pill under To sign, with no
    act. A process owing both envelope and fee sits under Envelope due only.
  - **The process fee** column shows wherever a fee is recorded; states with no fee
    (Gujarat, Punjab & Haryana) need the backend to say so before the column can hide.
- Court rail (court side), built to `navigation.md` v0.87 §3.1:
  - **Where court staff land.** The court home page is not described (`navigation.md`
    `Q-1`), and Dashboard and Registers comes after launch (`NAV-51`). At launch the
    rail has no row for `/employee`, where sign-in lands; All cases is the first row.
  - **Configurations** is not in the PRD's panel; the Account item has only name,
    courtroom and sign out (`NAV-65`). It stays in the profile menu behind
    `FF_COURT_CONFIGURATIONS`, so it is gone at launch. Should it go, or be specified?
  - **Screens with no item**: Approve copy application (`NAV-68`, no role approves copy
    applications), Sign orders (orders are signed from Pending orders, `SGN-02`) and the
    four separate signing queues still open by URL. Should any be retired?
  - **Withdrawn roles** Application onboarder (court-roles v10.8) and Evidence marker
    (v10.16) are still held in `lib/employee/seat-roles.ts`, because screens still read
    them (Mark as evidence reads Evidence marker; `EVM-26` gives it to Order drafter and
    Order signer).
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

- Order screen (court side), from the design review of 10 Dec 2026:
  - **Sign now beside Send for signing.** The designer asked for Send for signing to
    become a split button with _Sign now_. `SND-01` makes Send for signing the footer's
    only primary action, and only an order signer may sign (court-roles: a Typist holds
    order drafter and data filler, never signer). For a magistrate holding both roles it
    could save a step, but no PRD says so. Raised for product as a PRD change; not built.
  - **The readiness line.** A footer line names what still holds the send (attendance,
    order text, next hearing; `SND-02`, `SND-03`, `ATT-04`) and a refused send goes to the
    first one. The order items' mandatory gaps also hold the send (owner, 2026-11-27),
    which `SND-04` does not ask for; should they?
- Hearing's own question in the order data (`tickets/adjournment-reasons.md`, 30 Dec 2026):
  - **Asked the other way round.** `ADJ-01` asks "Was the hearing adjourned without any
    business being done?". The app asks "Was any business done in this hearing?" (owner),
    because nearly every hearing ends adjourned to a next date. The app's No is the PRD's
    Yes, so `ADJ-01` and what Gujarat's CIS takes from it (`CIF-78`) need the same change.
  - **At least one reason.** The ticket makes the answer mandatory, not the reasons. The app
    asks for at least one before the order data can be marked complete.
  - **Business and order items may disagree.** The app does not warn when the answer is No
    and the order carries order items. In Gujarat such a hearing goes to CIS as no business.
  - **Auto-fill.** Only _Complainant absent_ and _Accused absent_ fill in, from attendance.
    A PoA holder's absence fills nothing: the ticket does not name them.
- Pending applications in the order data (30 Dec 2026): taken off the hearing's order. An
  application is accepted or rejected in its own flow (owner, confirmed by product).
  `order-generation.md` still lists them there (`APL-01`, `APL-02`) and needs the change.

## Case file

From the Case File PRD (`case-file.md`, PRDs branch of dristi-be), and from building
its index in the app.

- **PRD `Q-5`: pages generated on download.** The cover page for each section or
  document, the cover page for the case file as a whole, and the format of the index
  (§5.1). The app's downloaded PDF keeps its existing cover, index and docket pages until
  these are set.
- **PRD `Q-10`: the title of a document submitted with a bail bond.** Until a PRD sets
  it, the case file has no name to show for it (§3.1). Blocking in the PRD. The sandbox
  names its one "Document attached: Surety bail bond of S. Mohanan" meanwhile.
- **PRD `Q-11`: Zimni orders.** In Punjab & Haryana, should Zimni orders be shown
  separately from normal orders? The app shows them with the other orders, as §1 says
  today.
- **The accused's written statement and the plea / examination under section 313 CrPC
  (351 BNSS).** No §1 category names them since v33 dropped the four kinds of recorded
  statement. The sandbox's choice: the plea record and the 351 questionnaire sit in
  Recorded statements, the accused's signed statement in Other documents. Both choices decide
  whether the paper can be marked as evidence and where an order links to it.

## Evidence and witness numbers (evidence-marking EVM v2.21)

The PRD leaves nothing open for the main path. These are the small choices the build made
where it was silent, each to confirm:

- **Renumber where a state has one series.** Gujarat numbers exhibits in a single series, so
  there is no other series to move a document to. The app offers only Unmark there. Should
  Renumber give the next number in the same series instead?
- **Marking again before the order is sent.** While a case's order from Mark as evidence or
  Mark witness is still a draft, the next marking joins it. Once it is sent for signing, the
  next marking starts a new order.
- **Something already in an order.** A document or person named in an order that has not been
  triggered cannot go into a second one; the case file offers "Open the order" instead.
  If something changes before the order is triggered so that a step no longer holds (for
  example, the exhibit was unmarked by another order), that step is skipped and the rest go
  ahead. The backend has to do the same, or refuse the order.
- **Which states allow unmark and renumber (EVM-27).** Each state has a switch and all of
  them are on. Nobody has confirmed the answer per state.
- **Numbers given before DRISTI (EVM-11a).** The next number has to follow those carried
  over from the old system. The sandbox starts from its sample exhibits; carrying the real
  ones over is backend work.
- **The older Sign evidence queue.** Numbers now come from orders, so the court's Sign
  evidence screen no longer has a part in marking. Remove it, or does it still have a use?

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

## PSS Act (Section 25) filing

The PSS Act brief lists these as open. The filing screens are built on the assumption
given for each, to be revisited when the answer comes:

- **Q-3. Which court:** is it always the complainant's crediting branch? Built that way:
  a PSS Act draft is never asked where the money was deposited (`jurisdictionByPayee`).
  To confirm with the courts.
- **Q-5. Return reasons:** the full list of reasons a bank gives for a failed debit. Built
  with an interim list: Balance insufficient, Exceeds arrangement, Other
  (`DEBIT_RETURN_REASONS`).
- **Q-8. Filing deadline:** does the one-month rule apply as it does to Section 138? Built
  that way: the limitation card is unchanged for PSS Act drafts.
- **Q-6 / Q-9. Representative's authority:** is it a document only, and does Section 138
  need it too? Built as a document only, on PSS Act drafts only, asked of each
  institution complainant (`DCM-P3`).
- **The case's amount:** the brief does not say what a PSS Act case's total is. Built as
  the sum of the failed debits: the preview's "Total transfer amount" and "Amount
  claimed". "Amount claimed" names no interest rate, since the PSS Act prayer leaves it
  blank (`caseAmountTotal`). The fee (Q-4) is not built on it yet.
- **Jurisdiction in the complaint's synopsis:** a cheque case cites Section 142(2) of the
  NI Act there. The brief gives no section for a PSS Act case, so its line reads
  "Jurisdiction" with no section cited.
- **Backend document types** (for engineering): the backend has no type for a debit
  mandate or a representative's authority. Until it does, both upload as
  `OTHER_SUPPORTING_DOCUMENT` under their own name; the loan statement and the loan
  agreement upload as `PROOF_OF_DEBT` (`lib/filing/data/cases-api.ts`).
- Bulk filing, changing a batch's complainants or advocates after it is created: the
  Bulk Filing PRD sets them once for every case at creation (`BLK-04`, `BLK-05`), then
  lets each case change its own, without touching the others (`BLK-06`). It does not
  say whether one change can reach many cases (for example, a new advocate on all 50).
  If it can: does it go to every case not yet signed, or to chosen ones, and what
  happens to a case whose parties were already changed on its own? Until answered,
  Common details is editable before the batch is created and read-only after it, and
  a case's parties are changed in that case (owner, 2026-11-11).

## Evidence and witness numbers (evidence-marking EVM v2.21)

The PRD leaves nothing open for the main path. These are the small choices the build made
where it was silent, each to confirm:

- **Renumber where a state has one series.** Gujarat numbers exhibits in a single series, so
  there is no other series to move a document to. The app offers only Unmark there. Should
  Renumber give the next number in the same series instead?
- **Marking again before the order is sent.** While a case's order from Mark as evidence or
  Mark witness is still a draft, the next marking joins it. Once it is sent for signing, the
  next marking starts a new order.
- **Something already in an order.** A document or person named in an order that has not been
  triggered cannot go into a second one; the case file offers "Open the order" instead.
  If something changes before the order is triggered so that a step no longer holds (for
  example, the exhibit was unmarked by another order), that step is skipped and the rest go
  ahead. The backend has to do the same, or refuse the order.
- **Which states allow unmark and renumber (EVM-27).** Each state has a switch and all of
  them are on. Nobody has confirmed the answer per state.
- **Numbers given before DRISTI (EVM-11a).** The next number has to follow those carried
  over from the old system. The sandbox starts from its sample exhibits; carrying the real
  ones over is backend work.
- **The older Sign evidence queue.** Numbers now come from orders, so the court's Sign
  evidence screen no longer has a part in marking. Remove it, or does it still have a use?

## Evidence still needed

- Confirmed product requirements / JTBD from PUCAR (not only statutory Requirements).
- Which practice-note observations ([domain/practice-notes.md](domain/practice-notes.md))
  are in scope to design for vs background context only.

When answers exist, add a `docs/product/` layer (e.g. personas, journeys) rather than
folding assumptions into `domain/`.
