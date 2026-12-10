"use client";

/**
 * Pay the filing bill of a backend case: the bill the backend raised at the last
 * signature, paid online through e-GRAS. It is the same window the in-browser demo bill
 * uses (`sign-section`), reading the backend's bill instead of working one out.
 *
 * "Pay" creates the payment and posts the browser to the gateway; the gateway's result
 * comes back through `/payments/return`, which takes the person back to Sign. There is no
 * bank picker: the backend uses its default bank (`EGRAS_DEFAULT_BANK`).
 *
 * A payment still waiting for the bank, or one that failed, is said in one line for now.
 * Design is drawing the payment failed / still pending windows; they replace those lines.
 */

import * as React from "react";
import { useTranslations } from "next-intl";

import {
  payProblem,
  recheckCasePayment,
  resumeCasePayment,
  startCasePayment,
  type PaymentStart,
  type PayProblem,
} from "@/lib/filing/case-payment";
import { money } from "@/lib/filing/format";
import { COURT } from "@/lib/filing/options";
import type { BilledLine } from "@/lib/filing/selectors";
import { useCaseBill } from "@/lib/filing/use-case-bill";
import {
  groupBill,
  PENDING_PAYMENT_KEY,
  pendingPaymentNote,
  sumAmounts,
} from "@/lib/payments/payment-flow";
import type { DemandItem, Payment, QuantityBreakdown } from "@/lib/payments/types";
import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { useCourtText } from "@/components/court/court-provider";
import { postProviderForm } from "@/components/esign/post-provider-form";
import { FeeGroup } from "@/components/filing/fee-group";
import { writeLocalStorageValue } from "@/hooks/use-local-storage-value";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { StatusLine } from "@/components/ui/status-line";

type CasePaymentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  caseId: string;
  /** The bill is paid (or nothing was due): the case is filed. */
  onFiled: (payment: Payment | null) => void;
};

/** Why the person is still here after pressing a button. */
type Problem = PayProblem | "no-gateway" | "bad-gateway";

type Translate = ReturnType<typeof useTranslations>;

/** "2 addresses × 1 round": the factors behind a line's quantity, in words. */
function factorNote(t: Translate, breakdown: QuantityBreakdown): string {
  return Object.entries(breakdown)
    .map(([name, n]) => {
      const one = n === 1;
      if (name === "addresses") {
        return one ? t("casePayment_oneAddress") : t("casePayment_nAddresses", { n });
      }
      if (name === "rounds")
        return one ? t("casePayment_oneRound") : t("casePayment_nRounds", { n });
      if (name === "advocates") {
        return one ? t("casePayment_oneAdvocate") : t("casePayment_nAdvocates", { n });
      }
      return `${n} ${name}`;
    })
    .join(" × ");
}

function toBilledLines(t: Translate, items: DemandItem[]): BilledLine[] {
  return items.map((item) => ({
    key: item.id,
    label: item.description,
    rate: item.unitAmount,
    units: item.quantity,
    unitNote: factorNote(t, item.quantityBreakdown),
    amount: item.amount,
  }));
}

function problemMessage(t: Translate, problem: Problem): string {
  switch (problem) {
    case "not-connected":
      return t("casePayment_notConnected");
    case "unreachable":
      return t("casePayment_unreachable");
    case "gateway-down":
      return t("casePayment_gatewayDown");
    case "gateway-refused":
      return t("casePayment_gatewayRefused");
    case "no-gateway":
      return t("casePayment_noGateway");
    case "bad-gateway":
      return t("casePayment_badGateway");
    default:
      return t("casePayment_payFailedGeneric");
  }
}

export function CasePaymentDialog({ open, onOpenChange, caseId, onFiled }: CasePaymentDialogProps) {
  const t = useTranslations();
  const courtText = useCourtText();
  /** On the way to the bank: the window cannot be closed under it. */
  const [busy, setBusy] = React.useState(false);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <ChromeDialogContent
        mobileSheet
        className="grid-rows-[auto_minmax(0,1fr)_auto] max-h-[calc(100svh-2rem)] sm:max-w-xl"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("signSection_payCourtFees")}</DialogTitle>
          <DialogDescription>
            {t("signSection_payableToTheCourtTextFor", { courtText: courtText(COURT.name) })}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the window, so every opening reads the bill afresh. */}
        <CasePaymentBody caseId={caseId} onFiled={onFiled} onBusyChange={setBusy} />
      </ChromeDialogContent>
    </Dialog>
  );
}

type CasePaymentBodyProps = {
  caseId: string;
  onFiled: (payment: Payment | null) => void;
  onBusyChange: (busy: boolean) => void;
};

function CasePaymentBody({ caseId, onFiled, onBusyChange }: CasePaymentBodyProps) {
  const t = useTranslations();
  const { state, reload } = useCaseBill(caseId);
  const [busy, setBusyState] = React.useState(false);
  // Which button is at work, so only that one shows it.
  const [checking, setChecking] = React.useState(false);
  const [problem, setProblem] = React.useState<Problem | null>(null);
  const setBusy = (next: boolean) => {
    setBusyState(next);
    onBusyChange(next);
  };

  const filed = state.status === "ready" && state.bill.kind === "filed" ? state.bill : null;
  // Said once: the parent records the payment and moves on to "Payment successful".
  const reported = React.useRef(false);
  React.useEffect(() => {
    if (!filed || reported.current) return;
    reported.current = true;
    onFiled(filed.payment);
  }, [filed, onFiled]);

  const go = async (start: () => Promise<PaymentStart>) => {
    setBusy(true);
    setProblem(null);
    try {
      const result = await start();
      if (result.kind === "redirect") {
        // Noted for the way back: the backend's redirect may not name the payment.
        writeLocalStorageValue(
          PENDING_PAYMENT_KEY,
          pendingPaymentNote(result.payment.id, new Date()),
        );
        // The page leaves for the bank; the button stays busy until it does.
        postProviderForm(result.form);
        return;
      }
      setProblem(result.kind);
    } catch (error) {
      const why = payProblem(error);
      // Paid, or a payment opened in another tab: show the bill as it is now.
      if (why === "bill-changed") reload();
      else setProblem(why);
    }
    setBusy(false);
  };

  // The backend asks the gateway first: reading the bill alone only repeats what it knows.
  const checkAgain = async (payment: Payment) => {
    setBusy(true);
    setChecking(true);
    setProblem(null);
    await recheckCasePayment(payment.id);
    setChecking(false);
    setBusy(false);
    reload();
  };

  let body: React.ReactNode;
  if (state.status === "loading" || filed) {
    body = (
      <p role="status" className="flex items-center gap-3 text-body text-muted-foreground">
        <Spinner className="size-5" />
        {t("casePayment_loading")}
      </p>
    );
  } else if (state.status === "error") {
    body = state.notConnected ? (
      <StatusLine tone="neutral">{t("casePayment_notConnected")}</StatusLine>
    ) : (
      <StatusLine
        tone="error"
        action={
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            {t("casePayment_tryAgain")}
          </Button>
        }
      >
        {t("casePayment_couldNotLoad")}
      </StatusLine>
    );
  } else if (state.bill.kind === "paid") {
    // Interim until design's waiting window: not "filed", since the case isn't yet.
    const { payment } = state.bill;
    body = (
      <StatusLine
        tone="success"
        title={t("casePayment_paidTitle")}
        action={
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            {t("casePayment_checkAgain")}
          </Button>
        }
      >
        {payment ? (
          <p>
            {t("casePayment_paidReceipt", {
              amount: money(payment.amount),
              reference: payment.providerReference ?? payment.paymentNumber,
            })}
          </p>
        ) : null}
        <p>{t("casePayment_filingPending")}</p>
      </StatusLine>
    );
  } else if (state.bill.kind === "not-ready") {
    body = (
      <StatusLine
        tone="info"
        action={
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            {t("casePayment_checkAgain")}
          </Button>
        }
      >
        {t("casePayment_notReady")}
      </StatusLine>
    );
  } else if (state.bill.kind === "problems") {
    body = (
      <StatusLine tone="warning" title={t("casePayment_problemsTitle")}>
        <ul className="flex flex-col gap-1">
          {state.bill.problems.map((p) => (
            <li key={`${p.field}:${p.message}`}>{p.message}</li>
          ))}
        </ul>
      </StatusLine>
    );
  } else if (state.bill.kind === "bill") {
    const { demand, openPayment, lastFailure } = state.bill;
    const live = demand.items.filter((item) => item.status !== "CANCELLED");
    const { court, process } = groupBill(live);
    body = (
      <>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          {/* Interim lines until design's still pending / failed windows arrive. */}
          {openPayment ? (
            <StatusLine tone="warning">
              {t("casePayment_pending", { amount: money(openPayment.amount) })}
            </StatusLine>
          ) : lastFailure ? (
            <StatusLine tone="error">
              {lastFailure.failureMessage
                ? t("casePayment_lastFailed", { reason: lastFailure.failureMessage })
                : t("casePayment_lastFailedGeneric")}
            </StatusLine>
          ) : null}
          <FeeGroup
            title={t("signSection_courtFees")}
            caption={t("signSection_dueBeforeTheComplaintIsRegistered")}
            lines={toBilledLines(t, court)}
            total={sumAmounts(court)}
          />
          {/* One line, not itemised (owner, 2026-10-08), as on the in-browser bill. */}
          <FeeGroup
            title={t("signSection_processFees")}
            lines={toBilledLines(t, process)}
            total={sumAmounts(process)}
            summary
          />
        </div>

        <div className="flex items-baseline justify-between gap-4 border-t border-hairline pt-4">
          <span className="text-body font-semibold">{t("signSection_payableNow")}</span>
          <span className="text-title-s font-semibold tabular-nums">{money(demand.dueAmount)}</span>
        </div>

        {problem ? <StatusLine tone="error">{problemMessage(t, problem)}</StatusLine> : null}

        {openPayment ? (
          // The backend refuses a second payment while this one is open (E06005).
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              size="lg"
              className="sm:flex-1"
              disabled={busy}
              onClick={() => void go(() => resumeCasePayment(openPayment))}
            >
              {busy && !checking ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {busy && !checking ? t("casePayment_redirecting") : t("casePayment_backToBank")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="sm:flex-1"
              disabled={busy}
              onClick={() => void checkAgain(openPayment)}
            >
              {checking ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {t("casePayment_checkAgain")}
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={busy || demand.dueAmount <= 0}
            onClick={() => void go(() => startCasePayment(demand))}
          >
            {busy ? <Spinner data-icon="inline-start" aria-hidden /> : null}
            {busy
              ? t("casePayment_redirecting")
              : t("signSection_payMoneyOnline", { money: money(demand.dueAmount) })}
          </Button>
        )}

        {/*
          "Change process & address" is hidden here on purpose. The backend bills the
          state's default rounds at every address of each accused (PR 406), and the
          choice can only be changed while the case is a draft (`PUT
          /cases/{id}/upfront-processes`, refused once signed). Bring it back, before
          signing, once upfront process choice is integrated.
        */}
      </>
    );
  }

  return body;
}
