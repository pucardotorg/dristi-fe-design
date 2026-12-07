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

## Evidence still needed

- Confirmed product requirements / JTBD from PUCAR (not only statutory Requirements).
- Which practice-note observations ([domain/practice-notes.md](domain/practice-notes.md))
  are in scope to design for vs background context only.

When answers exist, add a `docs/product/` layer (e.g. personas, journeys) rather than
folding assumptions into `domain/`.
