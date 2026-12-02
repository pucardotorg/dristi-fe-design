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
