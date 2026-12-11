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

## Evidence still needed

- Confirmed product requirements / JTBD from PUCAR (not only statutory Requirements).
- Which practice-note observations ([domain/practice-notes.md](domain/practice-notes.md))
  are in scope to design for vs background context only.

When answers exist, add a `docs/product/` layer (e.g. personas, journeys) rather than
folding assumptions into `domain/`.
