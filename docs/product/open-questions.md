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
  until the backend is fixed. Open: whether e-GRAS ever turns a cancelled payment into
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
