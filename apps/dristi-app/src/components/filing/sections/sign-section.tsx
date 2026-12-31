"use client";

/**
 * Sign the complaint — the document in the column, and one rail beside it carrying both
 * who has signed and what you can do about it (stacked above the document below `xl`).
 *
 * It keeps the filing's Sections rail like every other step: the old two-rail layout ate
 * the width the rail needed, which left Sign the one screen you could not navigate out of
 * the way the rest of the flow had taught you.
 *
 * Committing to a mode is its own step, not a click on the rail: the rail carries one
 * "Continue to signing" button ("Sign and take your oath" when you sign for a complainant
 * in a state that asks for an oath, since the oath follows the signature in the same
 * window — advocates never take one, `OTH-3`), which opens a dialog naming
 * both paths and what each one does to the *other* signatories — before either is
 * clickable, not after. Nothing here is a private action; every party on the complaint
 * signs the one way that was chosen.
 *
 * The paying half of the flow lives here too: fees → process and address → payment →
 * the case file number. The document is the backend's PDF of the copy being signed once
 * the case is locked for signing, and otherwise the shared court sheet Preview renders.
 *
 * Signing and payment are the one part of this flow with no real system behind them yet.
 * They are wired to the draft (who signed, in what mode, what was chosen, what was
 * "paid") and every screen that stands in for a real service says so in place.
 */

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  notify,
  OutcomeHeader,
  OutcomeSummary,
  StatusLine,
  StatusMark,
} from "@/components/feedback";
import { MissingDetailsDialog } from "@/components/filing/missing-details-dialog";
import { signingAllowed, useSigningReadiness } from "@/lib/filing/use-signing-readiness";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionRow,
  DescriptionTerm,
} from "@/components/ui/description-list";
import {
  BellIcon,
  CheckIcon,
  CopyIcon,
  FileXIcon,
  FlaskConicalIcon,
  LifeBuoyIcon,
  LockIcon,
  PenOffIcon,
  SendIcon,
  SignatureIcon,
  UploadIcon,
  ChevronRightIcon,
} from "lucide-react";

import { appUrl } from "@/lib/config";
import { signingRules } from "@/lib/filing/config";
import {
  lockForSigning,
  readEsignAttempt,
  returnCaseToDraft as reopenCaseOnBackend,
  type ReturnToDraftResult,
} from "@/lib/filing/case-esign";
import { parseEsignOutcome, type EsignOutcome } from "@/lib/filing/esign-outcome";
import { lockForPaperSigning } from "@/lib/filing/case-paper-signing";
import { ESIGN_RETURN_PATH } from "@/lib/esign/esign-flow";
import { useComplaintPdfDownload } from "@/lib/filing/use-complaint-pdf-download";
import { newCaseFileNumber, newPaymentRef } from "@/lib/filing/data";
import {
  applySigningPackage,
  leavingSignAsks,
  recordSigningRound,
  signedSlots,
  signsOnBackend,
  voidedSlots,
} from "@/lib/filing/signing-package";
import { useSigningPackage } from "@/lib/filing/use-signing-package";
import { signStepLocked } from "@/lib/filing/sign-readiness";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { useFilingSettings } from "@/lib/filing/use-filing-settings";
import { discardStoredFile } from "@/lib/filing/files";
import { money, toLongDate } from "@/lib/filing/format";
import {
  CHANNEL_FEE,
  COURT,
  DELIVERY_CHANNEL,
  DELIVERY_MIN_ROUNDS,
  PROCESS_OPTIONS,
} from "@/lib/filing/options";
import { useProfile } from "@/lib/filing/profile";
import {
  feeBill,
  isOutstanding,
  processPlan,
  signatories,
  type AccusedPlan,
} from "@/lib/filing/selectors";
import { FILINGS_HOME, neighbours, PAY_INTENT_PARAM } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { markDraftPaid, readCasePayment } from "@/lib/filing/case-payment";
import { PAYMENT_RESULT_PARAM } from "@/lib/payments/payment-flow";
import type { Payment } from "@/lib/payments/types";
import { useTasks } from "@/lib/tasks/store";
import { dateTime } from "@/lib/tasks/format";
import { refile } from "@/lib/tasks/transitions";
import type { PendingPayment, SignInstrument, Signatory } from "@/lib/filing/types";
import { SAMPLE_DECLINE_MESSAGE } from "@/lib/payment/gateway";
import type { GatewayAnswer, UnpaidAnswer } from "@/lib/payment/gateway";
import { IS_SANDBOX } from "@/lib/data/source";
import { useFlag } from "@/components/flags/flags-provider";
import { cn } from "@/lib/utils";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { useSourceDock } from "@/hooks/use-min-width";
import { TOP_BAR_HEIGHT } from "@/components/filing/chrome";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { DownloadPdfButton } from "@/components/filing/download-pdf-button";
import { CasePaymentDialog } from "@/components/filing/case-payment-dialog";
import { FeeGroup } from "@/components/filing/fee-group";
import { useBrowserBackGuard } from "@/components/filing/browser-back-guard";
import { SectionNotice } from "@/components/filing/notices";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain, useSourceRailSlot } from "@/components/filing/filing-shell";
import { useCourt, useCourtText } from "@/components/court/court-provider";
import { useLeaveGuard } from "@/components/filing/leave-guard";
import { useTaskActions } from "@/components/tasks/use-task-actions";
import {
  SignFlowDialog,
  type CommitMode,
  type SignFlowStart,
} from "@/components/filing/sign-flow-dialog";
import { GatewayResultMenu } from "@/components/payment/gateway-result-menu";
import { GATEWAY_MS } from "@/components/payment/payment-steps";
import { useStageFade } from "@/components/chrome/stage-fade";
import { ComplaintPdf } from "@/components/filing/sections/preview/complaint-pdf";
import { CourtDocument } from "@/components/filing/sections/preview/court-document";
import { useFilePicker } from "@/components/filing/use-file-picker";
import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { Identifier } from "@/components/chrome/identifier";
import { useTranslations } from "next-intl";
import { translateText } from "@/i18n/translate-text";

type ModalKey =
  | "esign"
  | "dsc"
  | "upload"
  | "payment"
  | "procaddr"
  | "processing"
  | "success"
  | "pending"
  | "not-filed"
  | null;

/** The pay window's stages, in the order it moves through them. */
type PayStage = "bill" | "outcome";
const PAY_STAGES: readonly PayStage[] = ["bill", "outcome"];
/** A status check asks about a payment already made: cancelling is no longer possible. */
const CHECK_ANSWERS: readonly GatewayAnswer[] = [
  "success",
  "paid-not-filed",
  "pending",
  "failed",
  "offline",
  "unreachable",
];
/** Sandbox: once paid, a check asks only whether the case has reached the court. */
const FILING_CHECK_ANSWERS: readonly GatewayAnswer[] = ["success", "paid-not-filed"];

/* ───────────────────────────── Signature rail ──────────────────────── */

/**
 * Who must sign, and where each of them has got to.
 *
 * A row states only what has actually happened. Before the requests go out there is no
 * "Pending" chip on anybody, because nobody has been asked — a roster that shows a case
 * waiting on signatures the system was never told to collect is the screen describing a
 * state it never entered (owner's colleague, 2026-09-23).
 */
/** One row's status, as its one chip: done, oath still due, or waiting on them. */
/**
 * What to tell the filer when the case could not go back to draft for editing. Null when
 * their sign-in has ended: the shell's session-ended dialog already says so and offers
 * Sign in, and "couldn't reopen" beside it would read as a fault with the case
 * (dristi-fe-develop#102).
 */
function reopenFailureMessage(
  tr: ReturnType<typeof useTranslations>,
  result: Exclude<ReturnToDraftResult, "returned">,
): string | null {
  if (result === "session-ended") return null;
  return result === "someone-signing"
    ? tr("signSection_someoneIsSigningNow")
    : tr("signSection_couldntReopenTheCase");
}

function rowChip(s: Signatory, requested: boolean) {
  if (s.status === "signed" && s.oathTaken === false) {
    return <Badge variant="secondary">Oath due</Badge>;
  }
  if (s.status === "signed") {
    return (
      <Badge variant="success">
        <CheckIcon aria-hidden />
        Done
      </Badge>
    );
  }
  return requested ? <Badge variant="secondary">Waiting</Badge> : null;
}

/**
 * One group of signatories — the complainants, or the advocates — as a section that
 * folds. The fold is the group, not the person: a closed group still says how far it has
 * got ("1 of 3 done"), and every row inside is one line of who and one chip of where,
 * with nothing to open. With every advocate signing, the list can run long; folding a
 * finished group keeps the rest in view without a scroll box (owner, 2026-10-09).
 */
function SignatureGroup({
  value,
  title,
  rows,
  requested,
}: {
  value: string;
  title: string;
  rows: Signatory[];
  requested: boolean;
}) {
  const tr = useTranslations();
  if (!rows.length) return null;
  const done = rows.filter((s) => !isOutstanding(s)).length;
  return (
    <AccordionItem value={value} className="border-hairline">
      <AccordionTrigger className="items-center gap-3 py-3 text-body-compact hover:no-underline">
        <span className="flex-1 font-medium text-foreground">{title}</span>
        <span className="font-normal text-muted-foreground tabular-nums">
          {tr("signSection_doneOfLengthDone", { done: String(done), length: String(rows.length) })}
        </span>
      </AccordionTrigger>
      <AccordionContent className="pb-0">
        <ul className="flex flex-col">
          {rows.map((s) => (
            <li key={s.id} className="flex items-center gap-3 border-t border-hairline py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-body-compact font-semibold text-foreground">
                    {s.name}
                  </span>
                  {/* "You" is a caption, not a second chip. */}
                  {s.you ? (
                    <span className="shrink-0 text-body-compact text-muted-foreground">
                      {tr("signSection_you")}
                    </span>
                  ) : null}
                </span>
                <span className="truncate text-body-compact text-muted-foreground">{s.role}</span>
              </span>
              <span className="shrink-0">{rowChip(s, requested)}</span>
            </li>
          ))}
        </ul>
      </AccordionContent>
    </AccordionItem>
  );
}

/**
 * The state of the signing, as one chip.
 *
 * The rail's three states read the same until they are named and coloured, which is what
 * the owner found on the render (2026-09-24: *"it looks the same to me and does not
 * communicate one has committed to the signature mode"*). One chip, one meaning: grey
 * while nothing has been asked, blue while the court's system is waiting on somebody,
 * green when there is nothing left to collect.
 */
function stateChip(
  all: Signatory[],
  requested: boolean,
  onPaper: boolean,
): { variant: "secondary" | "info" | "success"; label: string } {
  const signed = all.filter((s) => s.status === "signed").length;
  if (all.length > 0 && !all.some(isOutstanding)) {
    return { variant: "success", label: `${signed} of ${all.length} signed` };
  }
  // Every signature is in and an oath is not — not done, and not "signing".
  if (all.length > 0 && signed === all.length)
    return { variant: "info", label: "signSection_oathPending" };
  if (onPaper) return { variant: "secondary", label: "signSection_physicalDocument" };
  if (!requested) return { variant: "secondary", label: "signSection_notSent" };
  return { variant: "info", label: `${signed} of ${all.length} signed` };
}

const SIGNATURES_HEADING = "sign-signatures";

function SignatureSummary({
  complainants,
  advocates,
  requested,
  onPaper,
  action,
}: {
  complainants: Signatory[];
  advocates: Signatory[];
  requested: boolean;
  onPaper: boolean;
  /** A control beside the state chip — the sandbox's links menu. */
  action?: React.ReactNode;
}) {
  const tr = useTranslations();
  const all = [...complainants, ...advocates];
  const chip = stateChip(all, requested, onPaper);

  return (
    <div className="flex flex-col gap-4">
      {/* The block header the newer advocate screens use: the title, and the one fact
          about it opposite (`case-overview`'s `BlockHeader`). */}
      <div className="flex flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id={SIGNATURES_HEADING} className="text-body font-semibold text-foreground">
            {tr("signSection_signatures")}
          </h2>
          <span className="flex items-center gap-1">
            <Badge variant={chip.variant} className="tabular-nums">
              {translateText(tr, chip.label)}
            </Badge>
            {action}
          </span>
        </div>
        {/* Which way this complaint is being signed, once that has been settled. The
            count alone never said it, and the owner could not tell from the rail that a
            mode had been chosen at all (2026-09-24). */}
        {requested || onPaper ? (
          <p className="text-body-compact text-muted-foreground">
            {onPaper
              ? tr("signSection_onePdfCarryingEveryPartysSignature")
              : tr("signSection_eachPartyESignsWithTheir")}
          </p>
        ) : null}
      </div>
      <Accordion
        type="multiple"
        defaultValue={["complainants", "advocates"]}
        // Ruled above and below, so the record ends on a line of its own and the acts
        // start under it — no separate divider and no gap between the two.
        className="border-y border-hairline"
      >
        <SignatureGroup
          value="complainants"
          title={tr("signSection_complainants")}
          rows={complainants}
          requested={requested}
        />
        <SignatureGroup
          value="advocates"
          title={tr("signSection_advocates")}
          rows={advocates}
          requested={requested}
        />
      </Accordion>
    </div>
  );
}

export function SignSection() {
  const tr = useTranslations();
  const courtText = useCourtText();
  const { nativelyDigital } = useFilingSettings();
  const { draft, update, hrefFor, flush } = useFiling();
  const { profile } = useProfile();
  const { prev } = neighbours("sign");
  const { input } = useFilePicker();
  const router = useRouter();
  const docked = useSourceDock();
  const slot = useSourceRailSlot();

  const [modal, setModal] = React.useState<ModalKey>(null);
  /*
   * Back from Aadhaar e-sign with the signature recorded (`?esign=signed`, set by the
   * landing route): the signing window opens on its outcome, once, and the query is
   * dropped so a reload does not announce it again.
   */
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [esignBack] = React.useState(() => parseEsignOutcome(searchParams.get("esign")));
  const esignReturn = esignBack === "signed";
  /*
   * Back from Aadhaar e-sign without a signature (`?esign=failed`, …), or found on arrival
   * from the attempt the draft remembers: the window opens on what happened, with the way
   * forward, until it is closed.
   */
  const [esignOutcome, setEsignOutcome] = React.useState<EsignOutcome | null>(
    esignBack && esignBack !== "signed" ? esignBack : null,
  );
  /** The signing window, and the stage the complaint is actually at when it opens. */
  const [flowOpen, setFlowOpen] = React.useState(esignBack !== null);
  const [flowStart, setFlowStart] = React.useState<SignFlowStart>(
    esignReturn ? "status" : esignBack ? "attempt" : "choose",
  );
  /** How the person asked to leave while this version is out for signature. */
  const [leaveTo, setLeaveTo] = React.useState<{ go: () => void } | null>(null);
  /** The other way round, asked only when there is an uploaded copy to discard. */
  const [digitalSwitchOpen, setDigitalSwitchOpen] = React.useState(false);
  /** A reminder just went out — said once, then it goes quiet again. */
  const [reminded, setReminded] = React.useState(false);
  /** Sandbox: what the gateway answers to the next Pay or status check. */
  const [gateway, setGateway] = React.useState<GatewayAnswer>("success");
  /** Why the last attempt took nothing, told before the bill comes back. */
  const [unpaid, setUnpaid] = React.useState<UnpaidAnswer>("failed");
  /** The gateway's own words for a decline, when it gives any. */
  const [declineReason, setDeclineReason] = React.useState<string | null>(null);
  /** A status check that never reached the gateway; the attempt is still pending. */
  /** Why the last status check got no answer: the payer's connection, or the gateway. */
  const [checkFailed, setCheckFailed] = React.useState<"offline" | "unreachable" | null>(null);
  /*
   * The pay window has two stages: the bill, and the failed outcome a declined payment
   * opens on. "Try again" fades it back to the bill in the same window
   * (`useStageFade`), so the failure is told as an outcome first, like success.
   */
  const payFlow = useStageFade<PayStage>("bill", PAY_STAGES);
  const payButtonRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (payFlow.changed && payFlow.stage === "bill") payButtonRef.current?.focus();
  }, [payFlow.changed, payFlow.stage]);
  /** Open the pay window on its bill, wherever it is opened from. */
  const openBill = () => {
    payFlow.resetStage("bill");
    setModal("payment");
  };
  /** The pending outcome was just reached, so it plays; reopened, it stays still. */
  const [pendingFresh, setPendingFresh] = React.useState(false);
  /** The attempt the pending window shows, kept while it closes after the gateway answers. */
  const [pendingShown, setPendingShown] = React.useState<PendingPayment | null>(null);
  /** Asking the gateway about the pending attempt; the window stays and its button waits. */
  const [checking, setChecking] = React.useState(false);
  /** The paid-but-not-filed outcome was just reached, so it plays; reopened, it stays still. */
  const [notFiledFresh, setNotFiledFresh] = React.useState(false);
  /** The payment that window shows, kept while it closes once the case is filed. */
  const [notFiledShown, setNotFiledShown] = React.useState<PendingPayment | null>(null);
  /**
   * The case was filed by a check after the payment had already been received, so the
   * success window leads with the filing, not the payment the person already knew about.
   */
  const [filedOnCheck, setFiledOnCheck] = React.useState(false);

  const [copied, setCopied] = React.useState(false);
  const remindTimer = React.useRef<number | null>(null);
  const payTimer = React.useRef<number | null>(null);
  const copyTimer = React.useRef<number | null>(null);
  React.useEffect(
    () => () => {
      if (payTimer.current) window.clearTimeout(payTimer.current);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      if (remindTimer.current) window.clearTimeout(remindTimer.current);
    },
    [],
  );

  // Main's Copy link after filing (#198), shown only with FF_FILING_COPY_LINK.
  const copyLink = () => {
    if (typeof window !== "undefined") {
      try {
        void navigator.clipboard?.writeText(appUrl(hrefFor("preview")));
      } catch {
        /* clipboard blocked — the case number is on screen either way */
      }
    }
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const filed = draft.status === "filed";
  const sign = draft.sign;
  const pendingAttempt = sign.paymentPending ?? pendingShown;
  const unfiledPayment = sign.paidNotFiled ?? notFiledShown;

  /*
   * A filing scrutiny returned. After the corrections it comes back through this same
   * step, signed exactly as at e-filing (handover `SIG-07`), and is sent back to
   * scrutiny from here — no second court fee, so the footer's act is the send.
   */
  const returned = !!draft.scrutinyReturn;
  const resubmitted = !!draft.scrutinyReturn?.resubmittedAt;
  const { tasks } = useTasks();
  const { act, busy, online } = useTaskActions();
  const returnTask = returned
    ? tasks.find((t) => t.kind === "returned" && t.draftId === draft.id)
    : undefined;
  const [sendOpen, setSendOpen] = React.useState(false);
  /**
   * The one question the whole step turns on: has this complaint been sent for
   * signature? Until it has, nothing has left the building and everything here is still
   * the filer's own. After it has, other people hold tasks against this exact document.
   */
  const requested = sign.requestedAt !== null;
  const onPaper = sign.mode === "upload";
  /**
   * Whether paper signing is shown at all (`FF_SIGNED_COPY_UPLOAD`). Off, it can't be
   * chosen, and a filing already on paper shows none of its acts: it stays unusable until
   * the flag is on again (reviewer, 2026-12-15).
   */
  const paperOffered = useFlag("FF_SIGNED_COPY_UPLOAD");
  const copyLinkShown = useFlag("FF_FILING_COPY_LINK");
  /** A filing left on paper while paper signing is off: none of its acts are shown. */
  const paperShelved = onPaper && !paperOffered;

  /*
   * A filing saved on the backend case is signed there. It arrives here as a checked draft;
   * choosing a way to sign locks it and creates the copy everyone signs (`commitToSigning`),
   * and Aadhaar e-sign signs that copy through C-DAC. A case with a copy is locked.
   * The roster below is still the draft's; each slot whose backend signatories have all
   * signed is marked signed here, so signatures made elsewhere (by another party, or on
   * the return from C-DAC) show on arrival. A scrutiny correction stays the demo it is.
   */
  const caseEsign = signsOnBackend(draft);
  const {
    state: packageState,
    clear: clearPackage,
    adopt: adoptPackage,
    refresh: refreshPackage,
  } = useSigningPackage(caseEsign ? draft.caseId : undefined);
  /*
   * Locked in the steps menu until the filing is complete; reached anyway (a bookmark, a
   * reload), a draft not on the backend goes back to Preview, which lists what is left. A
   * backend case is never sent back on this device's check: the backend decides, when Sign
   * is asked for and again when a way to sign is chosen (`lockForSigning`).
   */
  const lockedHere = signStepLocked(draft, profile);
  React.useEffect(() => {
    if (lockedHere) router.replace(hrefFor("preview"));
  }, [lockedHere, router, hrefFor]);
  /*
   * What made a signature the package newly shows. Aadhaar comes back through C-DAC and a
   * fresh page; a DSC signs inside the window, which says so here before the package is
   * read again (`afterSignature`). The effect below takes the note once that package shows
   * a new signature. If the read fails, or shows none, the note is dropped here, so it can't
   * label a signature noticed later.
   */
  const signedOnPage = React.useRef<SignInstrument | null>(null);
  const afterSignature = React.useCallback(
    async (instrument: SignInstrument) => {
      signedOnPage.current = instrument;
      const pkg = await refreshPackage();
      const showsNewSignature = !!pkg && signedSlots(draft, pkg).some((slot) => !sign.signed[slot]);
      if (!showsNewSignature) signedOnPage.current = null;
    },
    [refreshPackage, draft, sign.signed],
  );
  const signingPackage = packageState.status === "ready" ? packageState.pkg : null;
  const newlySignedKey = (signingPackage ? signedSlots(draft, signingPackage) : [])
    .filter((slot) => !sign.signed[slot])
    .join(" ");
  // Aadhaar marks the package no longer has: the case was returned to draft and prepared
  // again, so this round starts unsigned (and the question how to sign is asked again).
  const voidedKey = (signingPackage ? voidedSlots(draft, signingPackage) : []).join(" ");
  // The draft already caught up with the package as it opened (`useCaseCatchUp`); this keeps
  // it in line while the step is open, as signatures arrive.
  React.useEffect(() => {
    if (!signingPackage || (!newlySignedKey && !voidedKey)) return;
    const at = new Date().toISOString();
    const instrument = signedOnPage.current ?? "aadhaar";
    signedOnPage.current = null;
    update((d) => {
      applySigningPackage(d, signingPackage, at, instrument);
    });
  }, [signingPackage, newlySignedKey, voidedKey, update]);

  /** The window's outcome names the Aadhaar signature until it is first closed. */
  const [returnOutcome, setReturnOutcome] = React.useState(esignReturn);
  React.useEffect(() => {
    if (!esignBack) return;
    router.replace(pathname);
    // Signed: nothing left to say about the attempt. Otherwise it is kept until the window
    // closes, so "Try again" sends the same attempt to C-DAC again.
    if (esignBack === "signed") {
      update((d) => {
        d.sign.esignAttempt = null;
      });
    }
  }, [esignBack, pathname, router, update]);

  /*
   * Arriving with an attempt still remembered and no result from the landing route: the
   * person left C-DAC's page some other way (the browser's Back, a closed tab). Ask the
   * backend where it stands and say so, once.
   */
  const attemptId = sign.esignAttempt?.transactionId ?? null;
  const askedAttempt = React.useRef(esignBack !== null);
  React.useEffect(() => {
    if (!attemptId || askedAttempt.current || filed) return;
    // Marked asked only once the answer is in: an aborted read (a re-render) asks again.
    const controller = new AbortController();
    readEsignAttempt(attemptId, controller.signal).then(
      (now) => {
        if (controller.signal.aborted) return;
        askedAttempt.current = true;
        if (now === "finish") {
          router.replace(`${ESIGN_RETURN_PATH}?transaction_id=${encodeURIComponent(attemptId)}`);
          return;
        }
        setEsignOutcome(now);
        setFlowStart("attempt");
        setFlowOpen(true);
      },
      () => {
        // The backend no longer knows it (a reset sandbox, say): nothing to say about it.
        if (controller.signal.aborted) return;
        askedAttempt.current = true;
        update((d) => {
          d.sign.esignAttempt = null;
        });
      },
    );
    return () => controller.abort();
  }, [attemptId, filed, router, update]);

  /*
   * The browser's Back from C-DAC can restore this page exactly as it was left: the window
   * open on "Opening Aadhaar e-sign…" for ever. Load it afresh instead, so it reads where
   * the attempt stands.
   */
  React.useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  /** The paid bill, recorded on the draft, and its outcome shown. */
  const recordFiled = (payment: Payment | null) => {
    const now = new Date().toISOString();
    update((d) => markDraftPaid(d, payment, now));
    setModal("success");
  };

  /*
   * Back from the payment gateway (`?payment=<id>`, set by `/payments/return`, which has
   * already waited for the outcome): a paid bill shows "Payment successful"; anything else
   * opens the pay window, which says what happened. The query is dropped, once.
   */
  const [paymentReturn] = React.useState(() => searchParams.get(PAYMENT_RESULT_PARAM));
  React.useEffect(() => {
    if (!paymentReturn) return;
    router.replace(pathname);
    let live = true;
    readCasePayment(paymentReturn).then(
      (payment) => {
        if (!live) return;
        if (payment.status === "SUCCESS") {
          const now = new Date().toISOString();
          update((d) => markDraftPaid(d, payment, now));
          setModal("success");
        } else {
          setModal("payment");
        }
      },
      () => {
        if (live) setModal("payment");
      },
    );
    return () => {
      live = false;
    };
  }, [paymentReturn, pathname, router, update]);

  /** The bill, derived from this draft — see `feeBill` for what makes it specific. */
  // The selected state's schedule (`CourtSwitch`); Kerala's is the default.
  const courtFees = useCourt().profile.fees;
  const bill = React.useMemo(() => feeBill(draft, courtFees), [draft, courtFees]);
  /** What each accused is having served — defaults applied, floors held (`PAY-10/11/15`). */
  const plans = React.useMemo(() => processPlan(draft), [draft]);

  // Who signs is derived from the parties, never stored: editing a party changes this list.
  const { complainants, advocates } = React.useMemo(
    () => signatories(draft, profile),
    [draft, profile],
  );
  const everyone = React.useMemo(() => [...complainants, ...advocates], [complainants, advocates]);
  // The same person can be both a complainant and the advocate — one signature covers
  // every capacity they sign in.
  const yous = everyone.filter((s) => s.you);
  const youSigned = yous.length > 0 && yous.every((s) => s.status === "signed");
  const allSigned = everyone.length > 0 && everyone.every((s) => s.status === "signed");
  /** Signatures *and* oaths — what the court fee actually waits on. */
  const complete = everyone.length > 0 && !everyone.some(isOutstanding);
  /* Already complete when the page opened: the notice stands still (skill `feedback-states`). */
  const [completeOnOpen] = React.useState(complete);

  /*
   * Arrived from "Pay court fee" (`?pay=1`): once the signatures have been read, the pay
   * window opens if every one is in. Either way the intent is used up then, so a signature
   * arriving later while the person is still here never opens payment unasked (over the
   * signing window, say). A filing still waiting on someone, filed already, or returned by
   * scrutiny just shows Sign. On the backend the signatures are settled once the package has
   * been read and applied to the draft; a draft off the backend has them already.
   */
  const [payIntent, setPayIntent] = React.useState(
    () => searchParams.get(PAY_INTENT_PARAM) === "1",
  );
  const signaturesSettled =
    !caseEsign ||
    ((packageState.status === "ready" || packageState.status === "failed") &&
      !newlySignedKey &&
      !voidedKey);
  if (payIntent && signaturesSettled) {
    // Adjusted while rendering, so the window opens in the same pass (react.dev,
    // "adjusting some state when a prop changes").
    setPayIntent(false);
    if (complete && !filed && !returned) setModal("payment");
  }
  const payQuery = searchParams.get(PAY_INTENT_PARAM);
  React.useEffect(() => {
    if (!payIntent && payQuery) router.replace(pathname);
  }, [payIntent, payQuery, router, pathname]);
  const anySigned = everyone.some((s) => s.status === "signed");
  const pending = everyone.filter((s) => s.status === "pending").length;
  /** Complainants who have signed and not yet sworn — advocates carry no oath (`OTH-3`). */
  const oathsOwed = everyone.filter((s) => s.status === "signed" && s.oathTaken === false);
  const yourOathOwed = oathsOwed.some((s) => s.you);
  /** Your oath follows your signature — one act, one CTA. */
  const yourOathAhead = yous.some((s) => s.oathTaken === false);
  /* Other people with something still to do, by link. On paper that is only an oath:
     each OTP is read out and typed into the signing window, and the oath link goes out
     with it (owner, 2026-12-10), so before the upload only those already sent count. */
  const othersOutstanding: Signatory[] =
    onPaper && !allSigned
      ? everyone.filter((s) => !s.you && s.oathTaken === false && !!sign.notified[s.id])
      : everyone.filter((s) => !s.you && isOutstanding(s));
  /*
   * Sandbox only: back signed from the stand-in C-DAC page on a draft with no backend case
   * (a sample draft). Nothing recorded the signature on a case, so it is marked here, as
   * the pretend OTP does.
   */
  const markedSampleSignature = React.useRef(false);
  React.useEffect(() => {
    if (!IS_SANDBOX || !esignReturn || draft.caseId || markedSampleSignature.current) return;
    if (yous.length === 0) return;
    markedSampleSignature.current = true;
    const at = new Date().toISOString();
    const ids = yous.map((s) => s.id);
    update((d) => {
      for (const id of ids) d.sign.signed[id] ??= { at, with: "aadhaar" };
    });
  }, [esignReturn, draft.caseId, yous, update]);

  /** Everyone the requests go out to — the signatories who are not at this keyboard. */
  const otherSigners = Math.max(0, everyone.length - yous.length);
  const others =
    otherSigners === 1
      ? tr("signSection_theOtherParty")
      : tr("signSection_theOtherOtherSignersParties", { otherSigners: String(otherSigners) });
  const have = otherSigners === 1 ? "has" : "have";

  /** What the footer's act waits on — the court fee, or the send back to scrutiny. */
  const opens = returned ? tr("signSection_sendingBackOpens") : tr("signSection_theCourtFeeOpens");
  /** Why the court fee is not open yet — said on the button that is shut, not beside it. */
  const payGate = allSigned
    ? `${opens} once ${oathsOwed.length === 1 ? "the last oath is" : "every oath is"} in.`
    : onPaper
      ? tr("signSection_opensOnceTheSignedCopyIs", { opens })
      : requested
        ? `${opens} once ${pending === 1 ? "the last signature is" : `all ${everyone.length} signatures are`} in${signingRules().oath ? ", with every oath" : ""}.`
        : `${opens} once every signature${signingRules().oath ? " and oath is" : " is"} in.`;

  /**
   * Every signature on this screen belongs to *this* version of the complaint. Going back
   * to change the case means the sheet the parties signed no longer exists, so the
   * signatures cannot survive the trip — the question is asked before the move, not after.
   *
   * It is asked from the moment the requests go out, not from the first signature: once
   * other people are holding a task against this document, editing it makes them sign
   * something else. So the guard catches "asked but nobody has signed yet" too.
   */
  /*
   * A case locked for signing refuses every edit on the backend, so going back to edit
   * returns it to draft first, once the question below is answered: signatures cleared,
   * the signing copy dropped. A case not locked (no way to sign chosen yet) has nothing to
   * lose and goes without asking. Refused while someone is mid-signature (E07039): the
   * person stays. Until the package has been read, the case counts as locked.
   */
  const frozenOnBackend = caseEsign && !(packageState.status === "ready" && !packageState.pkg);

  /*
   * A backend draft not yet locked is checked as the step opens, as "Continue to sign" and
   * the rail check it: the step is also reached without them (a draft resumes on the step
   * this browser last showed). Until the backend finds nothing missing, no way to sign is
   * offered; what is missing is listed with a way to each step that fixes it.
   */
  const unlockedOnBackend = caseEsign && packageState.status === "ready" && !packageState.pkg;
  const { state: readiness, retry: recheckReadiness } = useSigningReadiness(
    unlockedOnBackend && !filed ? draft.caseId : undefined,
  );
  const mayChooseSigning = signingAllowed(readiness);
  /** The list of what is missing opens on arrival; closed, the rail keeps a way back to it. */
  const [missingClosed, setMissingClosed] = React.useState(false);
  const returnCaseToDraft = React.useCallback(async (): Promise<boolean> => {
    const caseId = draft.caseId;
    if (!frozenOnBackend || !caseId) return true;
    const result = await reopenCaseOnBackend(caseId);
    if (result === "returned") {
      // The package read on arrival is gone with the round. Kept, it would mark its
      // signatures again the moment they are discarded, and the next visit would open on them.
      clearPackage();
      return true;
    }
    const message = reopenFailureMessage(tr, result);
    if (message) notify.error(message);
    return false;
  }, [draft.caseId, frozenOnBackend, tr, clearPackage]);

  /**
   * Every way off this step runs this first: the footer's Back, the steps rail and the
   * browser's back button. `go` is how that way leaves. `false` means nothing stands in the
   * way and the caller goes now; `true` means this took over, and `go` runs once the case
   * is back in draft, or after the question below is answered, or not at all.
   */
  const askBeforeLeaving = React.useCallback(
    (go: () => void) => {
      if (filed) return false;
      const asks = leavingSignAsks({
        anySigned,
        requested,
        backendCase: caseEsign,
        locked: frozenOnBackend,
      });
      if (!asks) {
        // Nothing to lose: how to sign is asked again on the next visit.
        if (requested) {
          update((d) => {
            d.sign.requestedAt = null;
            d.sign.notified = {};
          });
        }
        return false;
      }
      setLeaveTo({ go });
      return true;
    },
    [filed, anySigned, requested, caseEsign, frozenOnBackend, update, setLeaveTo],
  );

  /**
   * A way to sign was chosen in the window: lock the case and create the copy everyone
   * signs, before the window goes on. Turning to paper on a case locked for e-signing takes
   * it back to draft first and locks it again, then switches the round to paper
   * (`lockForPaperSigning`), so the backend holds a copy for the way actually chosen.
   * Answers what to say when it could not, so the window stays on the choice.
   */
  const commitToSigning = async (mode: CommitMode): Promise<string | null> => {
    const caseId = draft.caseId;
    if (!caseEsign || !caseId) return null;
    try {
      if (mode === "upload" && !onPaper && frozenOnBackend) {
        const reopened = await reopenCaseOnBackend(caseId);
        if (reopened !== "returned") {
          // The window stays on the choice whatever went wrong; under the session-ended
          // dialog it says why in the e-sign words already used for an ended sign-in.
          return reopenFailureMessage(tr, reopened) ?? tr("esign_sessionEnded");
        }
        clearPackage();
      }
      const pkg = await (mode === "upload" ? lockForPaperSigning(caseId) : lockForSigning(caseId));
      // The choice about to be written belongs to this round: a later read must not take
      // it for an earlier round's and clear it (`clearEarlierRound`).
      update((d) => {
        recordSigningRound(d, pkg);
      });
      adoptPackage(pkg);
      return null;
    } catch (error) {
      return caseFilingErrorMessage(error);
    }
  };
  const guardLeaving = React.useCallback(
    (href: string) => askBeforeLeaving(() => router.push(href)),
    [askBeforeLeaving, router],
  );
  useLeaveGuard(guardLeaving);
  // The browser's back button too. Closing the tab or typing an address can't be caught,
  // but needs nothing: the draft reopens on this step, so a frozen case is never edited.
  useBrowserBackGuard(!!draft.caseId && !returned, (leave) => {
    if (!askBeforeLeaving(leave)) leave();
  });

  /**
   * Take this version of the complaint out of signature: signatures void, requests
   * recalled, an uploaded copy forgotten. The mode itself survives — how this filing is
   * to be signed is a decision about the filing, not about the draft it was made on.
   */
  const discardSignatures = () => {
    const copy = sign.signedCopy;
    // Before filing, an oath affirms *this* draft, so it goes where the signatures go. In
    // a correction round it carries over unless scrutiny flagged it (`OTH-5`).
    const keepOaths = !!draft.scrutinyReturn;
    const oathFiles = keepOaths
      ? []
      : Object.values(sign.oaths).flatMap((o) => (o.video ? [o.video.file.id] : []));
    update((d) => {
      if (!keepOaths) d.sign.oaths = {};
      d.sign.signed = {};
      d.sign.requestedAt = null;
      d.sign.notified = {};
      d.sign.signedCopy = null;
      // Each party confirmed they had signed *this* sheet. A sheet that no longer
      // exists takes its confirmations with it.
      d.sign.confirmed = {};
    });
    if (copy) discardStoredFile(copy.id);
    for (const id of oathFiles) discardStoredFile(id);
  };

  const confirmLeave = async () => {
    const leaving = leaveTo;
    setLeaveTo(null);
    if (!(await returnCaseToDraft())) return;
    discardSignatures();
    leaving?.go();
  };

  // A filed draft must reach storage even if the tab closes on the success screen.
  React.useEffect(() => {
    if (filed) void flush();
  }, [filed, flush]);

  /*
   * The backend's own PDF, saved as a file: printing the page would bring the rail and the
   * rest of the screen with it. Every place it is offered fetches it afresh, so it works
   * where no PDF is on screen (the paper window, the filed record). A draft that never
   * reached the backend, or a scrutiny correction (whose changes are in this browser, not
   * in the backend's PDF), offers none.
   */
  const pdf = useComplaintPdfDownload(draft.scrutinyReturn ? undefined : draft.caseId, (error) =>
    notify.error(tr("signSection_couldntDownloadThePdf"), {
      description: caseFilingErrorMessage(error),
    }),
  );

  const closeModal = () => {
    setModal(null);
    setCheckFailed(null);
  };

  /**
   * Open the signing window where the complaint actually is. Nobody reaches the upload
   * without having said they cannot e-sign, so a paper draft with no confirmation on it
   * (one from before the question existed) opens on the question first.
   */
  const openFlow = (at: SignFlowStart) => {
    if (!mayChooseSigning) {
      if (readiness.status === "incomplete") setMissingClosed(false);
      return;
    }
    setFlowStart(at === "paper" && !sign.paperFallback ? "fallback" : at);
    setFlowOpen(true);
  };

  /*
   * ── The question asks itself on arrival ──
   *
   * Walking Review → Sign is walking towards a decision, so the step shows the document
   * and then puts the decision in front of the reader rather than waiting to be asked
   * (owner, 2026-09-23). Three guards keep it from becoming a wall:
   *
   * - it only asks while nothing has been decided (`requestedAt === null`, still digital)
   *   and there is somebody to ask about, so a signed or paper-bound complaint is never
   *   interrupted;
   * - it asks once per visit to this step: closing it lets the reader read the complaint
   *   undisturbed, and arriving again asks again until a mode is chosen (owner,
   *   2026-10-08 — remembering a close for the whole session read as the popup vanishing);
   * - and the window itself sends nothing until a card is pressed, so dismissing it
   *   costs nothing.
   *
   * The short delay is the point of it: the screen paints, the reader sees where they
   * are, and then the question arrives over it.
   */
  // A backend case is asked about only once it is known not to be locked: a locked case had
  // its way to sign chosen already (perhaps in another tab or on another device).
  const shouldAsk =
    esignBack === null &&
    !esignOutcome &&
    !filed &&
    !requested &&
    !onPaper &&
    everyone.length > 0 &&
    !allSigned &&
    !frozenOnBackend &&
    mayChooseSigning &&
    !lockedHere;
  /** Asked already on this visit — a close is not undone by a re-render. */
  const askedThisVisit = React.useRef(false);
  React.useEffect(() => {
    if (!shouldAsk || askedThisVisit.current) return;
    const timer = window.setTimeout(() => {
      askedThisVisit.current = true;
      setFlowStart("choose");
      setFlowOpen(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [shouldAsk]);

  /** Ask again, for everyone still waiting. The link itself does not change. */
  const remindAll = () => {
    const now = new Date().toISOString();
    update((d) => {
      for (const s of othersOutstanding) d.sign.notified[s.id] = now;
    });
    setReminded(true);
    if (remindTimer.current) window.clearTimeout(remindTimer.current);
    remindTimer.current = window.setTimeout(() => setReminded(false), 2500);
  };

  /**
   * Back to e-signing. Nothing goes out until the choice is made in the window, so this
   * only has something to undo when a copy was already uploaded or confirmed. A case locked
   * for paper goes back to draft first; choosing "Sign digitally" then locks it again.
   */
  const backToDigital = async () => {
    setDigitalSwitchOpen(false);
    if (onPaper && frozenOnBackend && !(await returnCaseToDraft())) return;
    const copy = sign.signedCopy;
    update((d) => {
      d.sign.mode = "digital";
      d.sign.paperFallback = null;
      d.sign.signed = {};
      d.sign.confirmed = {};
      d.sign.signedCopy = null;
    });
    if (copy) discardStoredFile(copy.id);
    openFlow("choose");
  };

  /**
   * Sandbox only — the other parties' links go nowhere, so this stands in for them
   * opening theirs and signing. It is the one way to walk the rest of the flow here, and
   * it says what it is on the button.
   */
  const sandboxSignOthers = () => {
    const at = new Date().toISOString();
    update((d) => {
      for (const s of everyone) {
        if (s.you) continue;
        // On paper the signatures are the copy's; only the oaths are by link.
        if (!onPaper && !d.sign.signed[s.id]) d.sign.signed[s.id] = { at, with: "aadhaar" };
        // No recording stands behind this one, and the roster says so.
        if (s.oathTaken === false) d.sign.oaths[s.id] = { at, video: null };
      }
    });
  };

  /** Sandbox: what one signatory sees when they open their link. */
  const linkFor = (s: Signatory) =>
    `/sign?draft=${encodeURIComponent(draft.id)}&as=${encodeURIComponent(s.id)}`;

  /**
   * Write one accused's choice. Only the difference from the court's defaults is
   * stored — writing the resolved plan back would freeze the notice round at whatever
   * the delay looked like on the day, which is exactly what `PAY-11` forbids.
   */
  const editPlan = (
    plan: AccusedPlan,
    change: (draft: {
      rounds: Record<string, number>;
      delivery: number;
      addresses: number[];
    }) => void,
  ) =>
    update((d) => {
      const next = {
        rounds: { ...plan.rounds },
        delivery: plan.delivery,
        addresses: [...plan.selected],
      };
      change(next);
      d.sign.process = { ...d.sign.process, [plan.accusedId]: next };
    });

  /**
   * How many rounds of one process this accused prepays. The floors are held here as
   * well as in the plan: the mandatory summons round is never offered as declinable,
   * and cutting summons rounds cuts the e-post that delivers them with it.
   */
  const setRounds = (plan: AccusedPlan, key: string, value: number) =>
    editPlan(plan, (next) => {
      const option = PROCESS_OPTIONS.find((p) => p.key === key);
      if (!option) return;
      next.rounds[key] = Math.min(option.maxRounds, Math.max(option.minRounds, value));
      if (key === "summons") {
        next.delivery = Math.min(next.rounds.summons, Math.max(DELIVERY_MIN_ROUNDS, next.delivery));
      }
    });

  /** How many of this accused's summons rounds go by e-post — separately chosen. */
  const setDelivery = (plan: AccusedPlan, value: number) =>
    editPlan(plan, (next) => {
      next.delivery = Math.min(next.rounds.summons, Math.max(DELIVERY_MIN_ROUNDS, value));
    });

  /** Where this accused's summons goes — at least one address stays selected. */
  const toggleAddress = (plan: AccusedPlan, index: number) =>
    editPlan(plan, (next) => {
      const chosen = next.addresses.includes(index)
        ? next.addresses.filter((i) => i !== index)
        : [...next.addresses, index].sort((a, b) => a - b);
      if (chosen.length) next.addresses = chosen;
    });

  /*
   * Paid files the case. Failed (the bank declined) and cancelled (the payer backed out on
   * the bank's page) are both told as "didn't go through": if money left the account, the
   * gateway refunds it. Unreachable (no internet, or the gateway is down) and refused
   * (the gateway rejected the request over our own setup, E06014) never reached the bank
   * and took nothing; refused points to support, since trying again fails the same way. Each is told as an outcome, then the bill
   * comes back. Pending means the money may have left
   * the bank: the draft keeps the attempt and Pay stays closed until the gateway
   * answers, so the fee cannot be taken twice. Paid but not filed (the backend could not
   * send the case to scrutiny) keeps the payment on the draft and Pay closed; the filer
   * can only check again. How the real gateway reports these is engineering's (efiling
   * §19.4).
   *
   * `at` is when the payment went through: a case filed later keeps that as its filing
   * date, as the backend does (`filed_at` from the payment's completion).
   */
  const settlePaid = (
    ref: string,
    amount: number,
    at = new Date().toISOString(),
    afterCheck = false,
  ) => {
    const caseNumber = newCaseFileNumber();
    update((d) => {
      d.sign.paid = true;
      d.sign.paidAt = at;
      d.sign.paidAmount = amount;
      d.sign.paymentRef = ref;
      d.sign.paymentPending = null;
      d.sign.paidNotFiled = null;
      d.sign.caseFileNumber = caseNumber;
      d.status = "filed";
      d.filedAt = at;
      d.sign.deliveryChannel = DELIVERY_CHANNEL;
    });
    setFiledOnCheck(afterCheck);
    setModal("success");
  };

  const settleNotFiled = (ref: string, amount: number) => {
    const now = new Date().toISOString();
    update((d) => {
      d.sign.paymentPending = null;
      d.sign.paidNotFiled = { ref, amount, at: now, checkedAt: null };
    });
    setNotFiledFresh(true);
    setModal("not-filed");
  };

  const settleUnpaid = (kind: UnpaidAnswer, reason: string | null = null) => {
    update((d) => {
      d.sign.paymentPending = null;
    });
    setUnpaid(kind);
    setDeclineReason(reason);
    payFlow.resetStage("outcome");
    setModal("payment");
  };

  const askGateway = (answer: (result: GatewayAnswer) => void) => {
    if (payTimer.current) window.clearTimeout(payTimer.current);
    const result = gateway;
    payTimer.current = window.setTimeout(() => answer(result), GATEWAY_MS);
  };

  const payNow = () => {
    const ref = newPaymentRef();
    const amount = bill.total;
    setModal("processing");
    askGateway((result) => {
      if (result === "success") return settlePaid(ref, amount);
      if (result === "paid-not-filed") return settleNotFiled(ref, amount);
      if (result === "failed") return settleUnpaid(result, SAMPLE_DECLINE_MESSAGE);
      if (result !== "pending") return settleUnpaid(result);
      const now = new Date().toISOString();
      update((d) => {
        d.sign.paymentPending = { ref, amount, at: now, checkedAt: null };
      });
      setPendingFresh(true);
      setModal("pending");
    });
  };

  /*
   * Ask the gateway again about the attempt it has not answered yet. A status check is
   * not a payment, so the window stays put and only its button waits; still pending
   * moves "Last checked" on. A check that cannot reach the gateway changes nothing about
   * the attempt, so the window says so in place and stays.
   */
  const checkPayment = () => {
    const pending = sign.paymentPending;
    if (!pending || checking) return;
    setChecking(true);
    setCheckFailed(null);
    setPendingFresh(false);
    setPendingShown(pending);
    askGateway((result) => {
      setChecking(false);
      if (result === "success") return settlePaid(pending.ref, pending.amount);
      if (result === "paid-not-filed") return settleNotFiled(pending.ref, pending.amount);
      if (result === "offline" || result === "unreachable") return setCheckFailed(result);
      if (result !== "pending") return settleUnpaid("failed", SAMPLE_DECLINE_MESSAGE);
      const now = new Date().toISOString();
      update((d) => {
        if (d.sign.paymentPending) d.sign.paymentPending.checkedAt = now;
      });
    });
  };

  /*
   * Ask again whether the paid case has reached the court. Against the backend this is
   * `submit-for-scrutiny`, which files a paid case: after the backend's own few retries
   * it is the only thing that does. Still refused moves "Last checked" on.
   */
  const checkFiling = () => {
    const payment = sign.paidNotFiled;
    if (!payment || checking) return;
    setChecking(true);
    setNotFiledFresh(false);
    setNotFiledShown(payment);
    askGateway((result) => {
      setChecking(false);
      if (result === "success") return settlePaid(payment.ref, payment.amount, payment.at, true);
      const now = new Date().toISOString();
      update((d) => {
        if (d.sign.paidNotFiled) d.sign.paidNotFiled.checkedAt = now;
      });
    });
  };

  /**
   * What the rail carries once the filing is done — the record, not the actions. The rail
   * is a white panel in both places it appears (its own column, and the card it stacks
   * into below `xl`), so the record block is one layer in from it either way.
   */
  const filedRecord = () => (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-body font-semibold">{tr("signSection_filed")}</h2>
        <p className="text-body-compact text-muted-foreground">
          {tr("signSection_thisComplaintHasBeenSubmittedAnd")}
        </p>
      </div>

      <dl className="flex flex-col gap-3 rounded-lg bg-surface-sunken p-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-compact font-medium text-muted-foreground">
            {tr("signSection_caseFileNumber")}
          </dt>
          <dd className="text-body font-semibold">
            {sign.caseFileNumber ? (
              <Identifier
                value={sign.caseFileNumber}
                label={tr("signSection_caseFileNumberLabel")}
              />
            ) : (
              <span className="tabular-nums">—</span>
            )}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-compact font-medium text-muted-foreground">
            {tr("signSection_filedOn")}
          </dt>
          <dd className="text-body-compact font-medium tabular-nums">
            {draft.filedAt ? toLongDate(draft.filedAt.slice(0, 10)) : "—"}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-compact font-medium text-muted-foreground">
            {tr("signSection_amountPaid")}
          </dt>
          <dd className="text-body-compact font-medium tabular-nums">
            {money(sign.paidAmount ?? bill.total)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-compact font-medium text-muted-foreground">
            {tr("signSection_paymentReference")}
          </dt>
          <dd className="text-body-compact font-medium break-all">
            {sign.paymentRef ? (
              <Identifier value={sign.paymentRef} label={tr("signSection_paymentReferenceLabel")} />
            ) : (
              "—"
            )}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2">
        {copyLinkShown ? (
          <Button type="button" variant="outline" onClick={copyLink}>
            <CopyIcon data-icon="inline-start" aria-hidden />
            {copied ? tr("signSection_copied") : tr("signSection_copyLink")}
          </Button>
        ) : null}
        {pdf.download ? (
          <DownloadPdfButton
            variant="ghost"
            onDownload={pdf.download}
            downloading={pdf.downloading}
          >
            {tr("signSection_downloadPdf")}
          </DownloadPdfButton>
        ) : null}
      </div>
    </div>
  );

  /**
   * ── What to do about the signatures ──
   *
   * It lives in the rail, under the roster it is about. It sat over the court document
   * for one pass and read as exactly that — a card on top of the complaint (owner,
   * 2026-09-24) — and the reason it left the rail in the first place, that the *decision*
   * was being made in side navigation, no longer holds: the decision is made in the
   * signing window now, and this is the handle that opens it.
   */
  const noSignatories = everyone.length === 0;

  /*
   * Sandbox — no link is actually sent, so each person's link can be opened here to walk
   * their side, or everyone else can be marked done in one go.
   */
  const sandboxLinks =
    IS_SANDBOX && othersOutstanding.length > 0 && !paperShelved ? (
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={tr("signSection_sandboxOpenTheSigningLinks")}
                // 32px to sit quietly beside the chip; the inset widens the hit area to 40.
                className="relative text-muted-foreground after:absolute after:-inset-1"
              >
                <FlaskConicalIcon aria-hidden />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>{tr("signSection_sandboxOpenTheSigningLinks")}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>{tr("signSection_noLinkIsSentOpenOne")}</DropdownMenuLabel>
          {othersOutstanding.map((s) => (
            <DropdownMenuItem key={s.id} asChild>
              <a href={linkFor(s)} target="_blank" rel="noreferrer">
                {s.name}
              </a>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={sandboxSignOthers}>
            {tr("signSection_markTheOthersAsDone")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  /** Where things stand, in one sentence, while something is still owed. */
  const waitingLine =
    !youSigned && yous.length > 0
      ? yourOathAhead
        ? tr("signSection_yourSignatureAndOathAreStill")
        : tr("signSection_yourSignatureIsStillNeeded")
      : yourOathOwed
        ? tr("signSection_yourSignatureIsInTakeYour")
        : yous.length === 0 && pending > 0
          ? /*
             * Nobody at this keyboard is a signatory — the clerk. An Aadhaar OTP or a DSC
             * is personal and cannot be used on someone else's behalf, so there is no
             * signing action here (owner's colleague, 2026-09-23).
             */
            tr("signSection_othersHaveTheLinkNobodyHere", { others, have })
          : pending > 0
            ? `Waiting on ${pending === 1 ? "one more party" : `${pending} more parties`}.`
            : `Waiting on ${oathsOwed.length === 1 ? "one oath" : `${oathsOwed.length} oaths`}.`;

  const signActions = noSignatories ? (
    <p className="text-body-compact text-muted-foreground">
      {tr("signSection_addAComplainantOrAnAdvocate")}
    </p>
  ) : complete ? (
    /* ── Every signature and oath is in ── */
    <div className="flex flex-col gap-3">
      <SectionNotice variant="success" announce="polite" still={completeOnOpen}>
        {onPaper
          ? tr("signSection_theUploadedCopyCarriesEverySignature")
          : tr("signSection_everyPartyHasSigned")}
        {signingRules().oath ? tr("signSection_andEveryoneHasTakenTheOath") : "."}{" "}
        {returned
          ? tr("signSection_youCanSendTheCorrectionsTo")
          : sign.paidNotFiled || sign.paymentPending
            ? null /* a payment is already out: never invite another */
            : tr("signSection_youCanPayTheCourtFee")}
      </SectionNotice>
      {onPaper && !paperShelved ? (
        <Button type="button" variant="ghost" className="w-full" onClick={() => openFlow("paper")}>
          <UploadIcon data-icon="inline-start" aria-hidden />
          {tr("signSection_replaceSignedCopy")}
        </Button>
      ) : null}
    </div>
  ) : paperShelved && !allSigned ? null : onPaper && !allSigned ? (
    /* ── A physical document ── */
    <div className="flex flex-col gap-3">
      <p className="text-body-compact text-muted-foreground">
        {tr("signSection_printItCollectEverySignatureThen")}
      </p>
      <Button type="button" size="lg" className="w-full" onClick={() => openFlow("paper")}>
        {tr("signSection_uploadSignedCopy")}
      </Button>
      {/* Either mode can be chosen from the other: a filer who picked paper and then
          found everyone can e-sign was stuck with the printer (owner, 2026-09-24). */}
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        onClick={() => {
          /* Only worth a question when there is something to discard. */
          if (sign.signedCopy || anySigned) setDigitalSwitchOpen(true);
          else void backToDigital();
        }}
      >
        <SignatureIcon data-icon="inline-start" aria-hidden />
        {tr("signSection_eSignInstead")}
      </Button>
    </div>
  ) : !requested && !onPaper ? (
    /* ── Nobody has been asked yet ── */
    <Button type="button" size="lg" className="w-full" onClick={() => openFlow("choose")}>
      {yourOathAhead ? tr("signSection_signAndTakeYourOath") : tr("signSection_continueToSigning")}
    </Button>
  ) : (
    /* ── Asked, and waiting — on a signature, or on an oath ── */
    <div className="flex flex-col gap-3">
      <p className="text-body-compact text-muted-foreground">{waitingLine}</p>

      {yous.length > 0 && !youSigned && !onPaper ? (
        <Button type="button" size="lg" className="w-full" onClick={() => openFlow("sign")}>
          {yourOathAhead
            ? tr("signSection_eSignAndTakeYourOath")
            : tr("signSection_addYourESignature")}
        </Button>
      ) : yourOathOwed ? (
        <Button type="button" size="lg" className="w-full" onClick={() => openFlow("oath")}>
          {tr("signSection_takeYourOath")}
        </Button>
      ) : null}

      <div className="flex flex-col gap-2">
        {othersOutstanding.length > 0 ? (
          <Button
            type="button"
            variant={(yous.length > 0 && !youSigned) || yourOathOwed ? "ghost" : "outline"}
            className="w-full"
            onClick={remindAll}
            disabled={reminded}
          >
            <BellIcon data-icon="inline-start" aria-hidden />
            {reminded ? tr("signSection_reminderSent") : tr("signSection_sendAReminder")}
          </Button>
        ) : null}
        {paperOffered && !onPaper && !allSigned ? (
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            /* Paper after the requests are out withdraws them. The window says so on
               the same stage that asks why, rather than in a confirmation of its own. */
            onClick={() => openFlow("fallback")}
          >
            <UploadIcon data-icon="inline-start" aria-hidden />
            {tr("signSection_uploadASignedCopyInstead")}
          </Button>
        ) : null}
      </div>
    </div>
  );

  /** In place of the acts while the backend's check holds signing back (`readiness`). */
  const readinessLine =
    readiness.status === "incomplete" ? (
      <StatusLine
        tone="neutral"
        still
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => setMissingClosed(false)}>
            {tr("signSection_seeWhatsMissing")}
          </Button>
        }
      >
        {tr("signSection_detailsStillNeededBeforeSigning")}
      </StatusLine>
    ) : readiness.status === "failed" ? (
      <StatusLine
        tone="error"
        action={
          <Button type="button" variant="outline" size="sm" onClick={recheckReadiness}>
            {tr("signSection_tryAgain")}
          </Button>
        }
      >
        {tr("signSection_couldntCheckTheFiling")}
      </StatusLine>
    ) : (
      <p role="status" className="flex items-center gap-3 text-body-compact text-muted-foreground">
        <Spinner className="size-5" />
        {tr("signSection_checkingTheFilingIsComplete")}
      </p>
    );

  /**
   * The rail is the record: who must sign, and where each of them has got to. It used to
   * carry the acts as well, and that is what made the one consequential decision of the
   * step read as a side panel (owner, 2026-09-23). The acts are in the column now.
   */
  const railBody = filed ? (
    filedRecord()
  ) : (
    <section aria-labelledby={SIGNATURES_HEADING} className="flex flex-col gap-4">
      <SignatureSummary
        complainants={complainants}
        advocates={advocates}
        requested={requested}
        onPaper={onPaper}
        action={sandboxLinks}
      />
      {mayChooseSigning ? signActions : readinessLine}
    </section>
  );

  const fixHref = returnTask ? `/tasks/${encodeURIComponent(returnTask.id)}/fix` : null;
  const backHref = filed
    ? hrefFor("preview")
    : fixHref
      ? fixHref
      : prev
        ? hrefFor(prev)
        : hrefFor("preview");

  /** Send the re-signed corrections to scrutiny — the act `refile` records on the task. */
  const sendBack = async () => {
    setSendOpen(false);
    if (!returnTask) {
      notify.error(tr("signSection_theScrutinyReturnForThisFiling"));
      return;
    }
    const done = await act(returnTask.id, refile, tr("signSection_correctionsSentToScrutiny"));
    if (!done) return;
    update((d) => {
      d.scrutinyReturn = { resubmittedAt: new Date().toISOString() };
    });
    router.push(`/tasks?task=${encodeURIComponent(returnTask.id)}`);
  };

  return (
    <>
      {input}

      <FilingMain width="wide" sourceOpen={docked}>
        <FilingPageHeader
          title={
            filed
              ? tr("signSection_complaintFiled")
              : returned
                ? tr("signSection_signTheCorrectedComplaint")
                : tr("signSection_signTheComplaint")
          }
          description={
            filed
              ? tr("signSection_filedInTheCourtTextUnder", { courtText: courtText(COURT.name) })
              : resubmitted
                ? tr("signSection_theCorrectionsHaveBeenSentBack")
                : returned
                  ? tr("signSection_scrutinyReturnedThisComplaintEveryoneSigns")
                  : tr("signSection_aCriminalComplaintUnderS138", {
                      courtText: courtText(COURT.name),
                    })
          }
        />

        {/* Below xl there is no width for a rail column, so the roster stacks here. */}
        <Card variant="raised" className="xl:hidden">
          <CardContent>{railBody}</CardContent>
        </Card>

        {/* Downloading belongs to the document, not to the step: the footer carries the
            walk through the filing, and a control for the paper in the column was
            competing with it (owner, 2026-09-24). */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-body font-semibold text-foreground">
            {tr("signSection_theComplaint")}
          </h2>
          {pdf.download ? (
            <DownloadPdfButton size="sm" onDownload={pdf.download} downloading={pdf.downloading}>
              {tr("signSection_downloadPdf")}
            </DownloadPdfButton>
          ) : null}
        </div>

        {/* The backend's PDF: for a case locked for signing, its copy, signatures and all,
            fetched again whenever the package moves on (locked, a new copy, a new
            signature); before that, the draft drawn as it stands. Without a backend case
            (a local draft, a correction round) the sheet is the draft's own. */}
        {caseEsign && packageState.status === "loading" ? (
          <div className="flex items-center justify-center py-16">
            <Spinner className="size-5 text-muted-foreground" />
          </div>
        ) : caseEsign && draft.caseId ? (
          <ComplaintPdf
            key={
              signingPackage
                ? `${signingPackage.currentFileId}:${signingPackage.signatories.filter((s) => s.hasSigned).length}`
                : "draft"
            }
            caseId={draft.caseId}
          />
        ) : (
          /* Scrolls on its own, so it is focusable — a keyboard user must be able to
             reach the scroll region to read the document. */
          <div
            tabIndex={0}
            role="region"
            aria-label={tr("signSection_complaintDocument")}
            className="max-h-[calc(100vh-18rem)] overflow-y-auto rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <CourtDocument draft={draft} nativelyDigital={nativelyDigital} />
          </div>
        )}
      </FilingMain>

      {/* From xl the rail takes the shell's third column, beside the document. */}
      {docked && slot
        ? createPortal(
            <aside
              aria-label={filed ? tr("signSection_filingRecord") : tr("signSection_signatures")}
              style={{ top: TOP_BAR_HEIGHT, height: `calc(100svh - ${TOP_BAR_HEIGHT})` }}
              className="sticky flex w-80 shrink-0 flex-col self-start overflow-y-auto border-l border-hairline bg-card p-6"
            >
              {railBody}
            </aside>,
            slot,
          )
        : null}

      {filed ? (
        <FilingFooter
          backHref={backHref}
          continueHref={FILINGS_HOME}
          continueLabel={tr("signSection_backToDashboard")}
          showSaveState={false}
        />
      ) : (
        <FilingFooter
          onBack={() => {
            if (!guardLeaving(backHref)) router.push(backHref);
          }}
          continueLabel={
            returned
              ? tr("signSection_sendCorrectionsToScrutiny")
              : sign.paidNotFiled
                ? tr("signSection_checkFiling")
                : sign.paymentPending
                  ? tr("signSection_checkPayment")
                  : tr("signSection_continueToPayFees")
          }
          /*
           * Nothing to pay for until the sheet is signed, so the step's one real action
           * stays dead until it is — and then it is the focal teal, as on every other
           * step. Blocked rather than disabled, so the reason can live on the control
           * instead of as a sentence taking a row of the footer beside it (owner,
           * 2026-09-24); pressing it says the same thing, for a reader who cannot hover.
           */
          continueBlocked={!complete || resubmitted || (returned && (!online || !!busy))}
          continueHint={complete ? undefined : payGate}
          showSaveState={false}
          onContinue={() => {
            if (resubmitted) {
              notify.neutral(tr("signSection_theseCorrectionsHaveAlreadyBeenSent"), {
                icon: SendIcon,
              });
              return;
            }
            if (!complete) {
              notify.neutral(payGate, { icon: LockIcon });
              return;
            }
            if (returned) {
              setSendOpen(true);
              return;
            }
            if (sign.paidNotFiled) {
              setNotFiledFresh(false);
              setModal("not-filed");
              return;
            }
            if (sign.paymentPending) {
              setPendingFresh(false);
              setModal("pending");
              return;
            }
            openBill();
          }}
        />
      )}

      <MissingDetailsDialog
        problems={readiness.status === "incomplete" && !missingClosed ? readiness.problems : null}
        draft={draft}
        onClose={() => setMissingClosed(true)}
        onGoTo={(step) => {
          const href = hrefFor(step);
          if (!guardLeaving(href)) router.push(href);
        }}
      />

      {/*
        ── Signing itself ──
        One window with stages: the decision that sends this out, the filer's own
        signature, the outcome, and the paper path. See `sign-flow-dialog`.
      */}
      <SignFlowDialog
        open={flowOpen}
        start={flowStart}
        onOpenChange={(open) => {
          setFlowOpen(open);
          if (!open) {
            setReturnOutcome(false);
            // Closing the window on an attempt's outcome is how the person stops: it is
            // not asked about again.
            if (esignOutcome) {
              update((d) => {
                d.sign.esignAttempt = null;
              });
            }
            setEsignOutcome(null);
          }
        }}
        onDownload={pdf.download}
        justSigned={returnOutcome ? "aadhaar" : undefined}
        esignOutcome={esignOutcome ?? undefined}
        onCommit={commitToSigning}
        onSigned={afterSignature}
        signingPackage={caseEsign ? signingPackage : null}
        onSigningPackage={adoptPackage}
        onRefreshPackage={refreshPackage}
      />

      {/* ── Choose process & address ── */}
      {/*
        This comes *before* the bill, because it is what the bill adds up. The court's
        rule is not one blanket opt-out but a floor and a ceiling per process (handover
        §19.3): one round of summons is mandatory, its delivery included; warrants and
        further summons rounds go up to four; notice is a single optional round. So the
        choice is offered per process, and the round the court insists on is simply not
        offered as declinable rather than offered and then refused.
      */}
      <Dialog open={modal === "procaddr"} onOpenChange={(open) => !open && closeModal()}>
        <ChromeDialogContent
          mobileSheet
          className="grid-rows-[auto_minmax(0,1fr)_auto] max-h-[calc(100svh-2rem)] sm:max-w-2xl"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{tr("signSection_changeProcessAddress")}</DialogTitle>
            <DialogDescription>{tr("signSection_whatTheCourtIssuesToThe")}</DialogDescription>
          </DialogHeader>

          <div className="flex min-h-0 flex-col gap-6 overflow-y-auto">
            {plans.map((plan) => {
              const rounds = plan.rounds;
              const line = bill.delivery.find((l) => l.key.startsWith(`${plan.accusedId}:`));
              /** 1 … summons rounds — e-post never falls below the mandatory round. */
              const deliveryChoices = Array.from(
                { length: Math.max(0, rounds.summons - DELIVERY_MIN_ROUNDS + 1) },
                (_, i) => DELIVERY_MIN_ROUNDS + i,
              );
              return (
                <section
                  key={plan.accusedId}
                  className={cn(
                    "flex flex-col gap-4",
                    // One accused needs no dividing from itself; several do.
                    plans.length > 1 && "border-t border-hairline pt-6 first:border-t-0 first:pt-0",
                  )}
                >
                  <h3 className="text-body font-semibold text-foreground">{plan.label}</h3>

                  {/* Addresses first: they multiply the summons, so where comes before
                      how many — a round cannot be priced until you know how far it
                      travels. */}
                  <FieldSet className="gap-3">
                    <FieldLegend className="text-body-compact font-medium">
                      {tr("signSection_whereSummonsIsServed")}
                    </FieldLegend>
                    {plan.addresses.length ? (
                      <>
                        {plan.addresses.map((address) => {
                          const id = `addr-${plan.accusedId}-${address.index}`;
                          return (
                            <Field key={address.index} orientation="horizontal">
                              <Checkbox
                                id={id}
                                checked={plan.selected.includes(address.index)}
                                onCheckedChange={() => toggleAddress(plan, address.index)}
                              />
                              <FieldContent>
                                <Label htmlFor={id} className="text-body-compact font-medium">
                                  {address.label}
                                </Label>
                                <FieldDescription className="text-caption">
                                  {address.text}
                                </FieldDescription>
                              </FieldContent>
                            </Field>
                          );
                        })}
                        <p className="text-caption text-muted-foreground">
                          {tr("signSection_summonsIsChargedForEachAddress")}
                        </p>
                      </>
                    ) : (
                      <p className="text-body-compact text-muted-foreground">
                        {tr.rich("signSection_addThisAccusedsAddressInThe", {
                          link: (chunks) => (
                            <Link
                              href={hrefFor("accused")}
                              className="font-medium text-primary underline underline-offset-2"
                            >
                              {chunks}
                            </Link>
                          ),
                        })}
                      </p>
                    )}
                  </FieldSet>

                  <FieldSet className="gap-3">
                    <FieldLegend className="text-body-compact font-medium">
                      {tr("signSection_processToPayForNow")}
                    </FieldLegend>
                    <div className="flex flex-col divide-y divide-hairline">
                      {PROCESS_OPTIONS.map((option) => {
                        const id = `process-${plan.accusedId}-${option.key}`;
                        const chosen = rounds[option.key] ?? option.minRounds;
                        const choices = Array.from(
                          { length: option.maxRounds - option.minRounds + 1 },
                          (_, i) => option.minRounds + i,
                        );
                        const amount = bill.process
                          .filter((l) => l.key === `${plan.accusedId}:${option.key}`)
                          .reduce((t, l) => t + l.amount, 0);
                        return (
                          <div
                            key={option.key}
                            className="flex flex-wrap items-start justify-between gap-4 py-3 first:pt-0"
                          >
                            <div className="flex min-w-56 flex-1 flex-col gap-0.5">
                              <Label htmlFor={id} className="text-body-compact font-medium">
                                {option.label}
                                {option.minRounds > 0 ? (
                                  <span className="text-muted-foreground">
                                    {tr("signSection_required")}
                                  </span>
                                ) : null}
                              </Label>
                              <p className="text-caption text-muted-foreground">
                                {translateText(tr, option.note)}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-4">
                              <NativeSelect
                                id={id}
                                className="w-40"
                                value={String(chosen)}
                                onChange={(e) =>
                                  setRounds(plan, option.key, Number(e.target.value))
                                }
                              >
                                {choices.map((n) => (
                                  <NativeSelectOption key={n} value={String(n)}>
                                    {n === 0
                                      ? tr("signSection_notNow")
                                      : n === 1
                                        ? tr("signSection_1Round")
                                        : tr("signSection_nRounds", { n: String(n) })}
                                  </NativeSelectOption>
                                ))}
                              </NativeSelect>
                              <span className="min-w-16 text-right text-body-compact font-medium tabular-nums">
                                {amount ? money(amount) : "—"}
                              </span>
                            </div>
                          </div>
                        );
                      })}

                      {/*
                        E-post is its own decision (`PAY-15`), not a consequence of the
                        summons count — you may prepay three rounds of summons and the
                        delivery of one. It only cannot go below the mandatory first
                        round, which is why "Not now" is absent here as it is above.
                      */}
                      <div className="flex flex-wrap items-start justify-between gap-4 py-3">
                        <div className="flex min-w-56 flex-1 flex-col gap-0.5">
                          <Label
                            htmlFor={`delivery-${plan.accusedId}`}
                            className="text-body-compact font-medium"
                          >
                            {CHANNEL_FEE.label}
                            <span className="text-muted-foreground">
                              {" "}
                              {tr("signSection_required")}
                            </span>
                          </Label>
                          <p className="text-caption text-muted-foreground tabular-nums">
                            {tr("signSection_moneyForEachAddressEveryRound", {
                              money: money(CHANNEL_FEE.amount),
                            })}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-4">
                          <NativeSelect
                            id={`delivery-${plan.accusedId}`}
                            className="w-40"
                            value={String(plan.delivery)}
                            onChange={(e) => setDelivery(plan, Number(e.target.value))}
                          >
                            {deliveryChoices.map((n) => (
                              <NativeSelectOption key={n} value={String(n)}>
                                {n === 1
                                  ? tr("signSection_1Round")
                                  : tr("signSection_nRounds", { n: String(n) })}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                          <span className="min-w-16 text-right text-body-compact font-medium tabular-nums">
                            {line ? money(line.amount) : "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </FieldSet>
                </section>
              );
            })}

            <p className="text-caption text-muted-foreground">
              {tr("signSection_anythingYouLeaveOutNowIs")}
            </p>
          </div>

          {/*
            The number the choices above are moving, kept in sight while they move —
            outside the scrolling list, so it cannot be scrolled past, and outside the
            footer, which stacks on a narrow screen and would carry it off the bottom.
          */}
          <div className="flex items-baseline justify-between gap-4 border-t border-hairline pt-4">
            <span className="text-body font-semibold">{tr("signSection_payableNow")}</span>
            <span className="text-title-s font-semibold tabular-nums">{money(bill.total)}</span>
          </div>

          <DialogFooter>
            <Button type="button" onClick={openBill}>
              {tr("signSection_backToFees")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      {/* ── Pay court fees ── */}
      {/*
        A bill, not a price tag. Two groups because the court treats them differently:
        court fees decide whether the complaint is registered at all, process fees buy
        delivery to the accused. Every line shows its rate and how many times it is
        charged, because the per-round and per-address ones move with the case and a
        total nobody can account for is a total nobody should be asked to pay. There is
        no switch here any more: what is being paid for was decided on the step before,
        process by process, and this screen only adds it up.
      */}
      {/*
        A filing on a backend case pays the bill the backend raised, online through e-GRAS
        (`CasePaymentDialog`); the window below is the in-browser demo bill, for drafts
        with no backend case.
      */}
      {caseEsign && draft.caseId ? (
        <CasePaymentDialog
          open={modal === "payment"}
          onOpenChange={(open) => !open && closeModal()}
          caseId={draft.caseId}
          onFiled={recordFiled}
        />
      ) : null}
      <Dialog
        open={modal === "payment" && !(caseEsign && draft.caseId)}
        onOpenChange={(open) => !open && closeModal()}
      >
        <ChromeDialogContent
          mobileSheet
          style={payFlow.panelStyle}
          showCloseButton={payFlow.stage === "bill"}
          className={cn(
            "max-h-[calc(100svh-2rem)] sm:max-w-xl",
            payFlow.stage === "bill"
              ? "grid-rows-[auto_minmax(0,1fr)_auto]"
              : "gap-0 overflow-hidden p-0",
          )}
          onInteractOutside={(event) => event.preventDefault()}
        >
          {payFlow.stage === "outcome" ? (
            /* ── Nothing taken: told as an outcome first, as success is ── */
            <div className={cn("flex flex-col", payFlow.sceneClassName)}>
              {/* A cancel on the bank's page is told as a decline: neither went through,
                  and the gateway does not reliably report a cancel. Money may still leave
                  the account and come back later, so nothing promises it was not taken.
                  Unreachable and refused never reached the bank, so nothing was taken. */}
              <OutcomeHeader
                key={unpaid}
                compact
                titleFrom="dialog"
                tone="error"
                title={
                  unpaid === "refused"
                    ? tr("signSection_paymentCouldntBeStarted")
                    : unpaid === "offline"
                      ? tr("signSection_couldntConnect")
                      : unpaid === "unreachable"
                        ? tr("signSection_paymentServiceIsntAvailable")
                        : tr("signSection_paymentDidntGoThrough")
                }
                body={
                  unpaid === "refused"
                    ? tr("signSection_noMoneyWasDebitedTryAgainLater")
                    : unpaid === "offline"
                      ? tr("signSection_checkYourInternetConnectionAndTryAgain")
                      : unpaid === "unreachable"
                        ? tr("signSection_noMoneyWasDebitedTryAgainIn")
                        : tr("signSection_ifAnyAmountWasDebitedItWill")
                }
              />
              {unpaid === "failed" && declineReason ? (
                <div className="p-6">
                  <OutcomeSummary>
                    <DescriptionList>
                      <DescriptionRow className="border-hairline">
                        <DescriptionTerm>{tr("signSection_reason")}</DescriptionTerm>
                        <DescriptionDetails>{declineReason}</DescriptionDetails>
                      </DescriptionRow>
                    </DescriptionList>
                  </OutcomeSummary>
                </div>
              ) : null}
              <footer className="flex shrink-0 flex-col gap-3 border-t border-hairline bg-surface-sunken px-6 pt-4 pb-[calc(--spacing(4)+env(safe-area-inset-bottom))] sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="sm:flex-1"
                  onClick={closeModal}
                >
                  {tr("signSection_close")}
                </Button>
                {/* Refused fails the same way until the backend's setup is fixed, so the
                    way forward is support, not another attempt. */}
                {unpaid === "refused" ? (
                  <Button asChild size="lg" className="sm:flex-1">
                    <Link href="/support">
                      <LifeBuoyIcon data-icon="inline-start" aria-hidden />
                      {tr("signSection_contactSupport")}
                    </Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="lg"
                    className="sm:flex-1"
                    onClick={() => payFlow.setStage("bill")}
                  >
                    {tr("signSection_tryAgain")}
                  </Button>
                )}
              </footer>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{tr("signSection_payCourtFees")}</DialogTitle>
                <DialogDescription>
                  {tr("signSection_payableToTheCourtTextFor", { courtText: courtText(COURT.name) })}
                </DialogDescription>
              </DialogHeader>

              <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
                <FeeGroup
                  title={tr("signSection_courtFees")}
                  caption={tr("signSection_dueBeforeTheComplaintIsRegistered")}
                  lines={bill.court}
                  total={bill.courtTotal}
                />

                {/* One line, not itemised (owner, 2026-10-08): what was chosen per process is
                    on Change process & address, below, for anyone who wants the detail. */}
                <FeeGroup
                  title={tr("signSection_processFees")}
                  lines={bill.process}
                  total={bill.processTotal}
                  summary
                />

                <FeeGroup
                  title={tr("signSection_deliveryOfSummonsDeliveryChannel", { DELIVERY_CHANNEL })}
                  lines={bill.delivery}
                  total={bill.deliveryTotal}
                  summary
                />
              </div>

              <div className="flex items-baseline justify-between gap-4 border-t border-hairline pt-4">
                <span className="text-body font-semibold">{tr("signSection_payableNow")}</span>
                <span className="text-title-s font-semibold tabular-nums">{money(bill.total)}</span>
              </div>

              <Button
                ref={payButtonRef}
                type="button"
                size="lg"
                className="w-full"
                onClick={payNow}
              >
                {tr("signSection_payMoneyOnline", { money: money(bill.total) })}
              </Button>

              {/*
                "Change process & address" (which opens the window above) is hidden for now.
                The backend bills the state's default process rounds at every address of each
                accused (dristi-be PR 406), and the choice can only be changed while the case
                is a draft (`PUT /cases/{id}/upfront-processes`, refused once signed). Bring it
                back, before signing, once upfront process choice is integrated; until then
                both bills use the defaults.
              */}
              {IS_SANDBOX ? (
                <DialogFooter className="flex-row items-center">
                  <GatewayResultMenu value={gateway} onChange={setGateway} />
                </DialogFooter>
              ) : null}
            </>
          )}
        </ChromeDialogContent>
      </Dialog>

      {/* ── Processing ── */}
      <Dialog open={modal === "processing"}>
        <ChromeDialogContent
          mobileSheet
          className="sm:max-w-sm"
          showCloseButton={false}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <Spinner className="size-8 text-primary" />
            <DialogTitle className="text-title-s font-semibold">
              {tr("signSection_processingPayment")}
            </DialogTitle>
            <DialogDescription className="text-body-compact">
              {tr("signSection_pleaseDontCloseOrRefreshThis")}
            </DialogDescription>
          </div>
        </ChromeDialogContent>
      </Dialog>

      {/* ── Payment pending ── */}
      {/*
        The gateway took the attempt but has not said whether the bank paid. Nothing
        here pays again: the only way on is to ask the gateway, and the draft keeps the
        attempt so Pay stays closed even after this window is shut.
      */}
      <Dialog
        open={modal === "pending" && !!pendingAttempt}
        onOpenChange={(open) => {
          if (!open && !checking) closeModal();
        }}
      >
        <ChromeDialogContent
          mobileSheet
          showCloseButton={false}
          className="gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <OutcomeHeader
            compact
            titleFrom="dialog"
            tone="info"
            still={!pendingFresh}
            title={tr("signSection_paymentPending")}
            body={tr("signSection_waitingForTheBankDontPayAgain")}
          />

          <div className="flex flex-col gap-4 p-6">
            {checkFailed ? (
              <StatusLine tone="error">
                {checkFailed === "offline"
                  ? tr("signSection_couldntConnectCheckYourInternetThenCheckAgain")
                  : tr("signSection_couldntReachTheGatewayCheckAgain")}
              </StatusLine>
            ) : null}
            {/* The amount is the first fact, on the same columns as the rest: not yet
                confirmed, so it carries no tick. */}
            <OutcomeSummary still={!pendingFresh}>
              <DescriptionList>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_amount")}</DescriptionTerm>
                  <DescriptionDetails className="font-semibold tabular-nums">
                    {pendingAttempt ? money(pendingAttempt.amount) : "—"}
                  </DescriptionDetails>
                </DescriptionRow>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_paymentReference")}</DescriptionTerm>
                  <DescriptionDetails>
                    {pendingAttempt ? (
                      <Identifier
                        value={pendingAttempt.ref}
                        label={tr("signSection_paymentReferenceLabel")}
                      />
                    ) : (
                      "—"
                    )}
                  </DescriptionDetails>
                </DescriptionRow>
                {pendingAttempt?.checkedAt ? (
                  <DescriptionRow className="border-hairline">
                    <DescriptionTerm>{tr("signSection_lastChecked")}</DescriptionTerm>
                    <DescriptionDetails className="tabular-nums">
                      <DateTimeValue iso={pendingAttempt.checkedAt} />
                    </DescriptionDetails>
                  </DescriptionRow>
                ) : null}
              </DescriptionList>
            </OutcomeSummary>
          </div>

          <footer className="flex shrink-0 flex-col gap-3 border-t border-hairline bg-surface-sunken px-6 pt-4 pb-[calc(--spacing(4)+env(safe-area-inset-bottom))] sm:flex-row sm:items-center">
            {/* The sandbox flask rides beside Close, so a phone keeps two rows. */}
            <div className="flex items-center gap-3 sm:contents">
              <GatewayResultMenu value={gateway} onChange={setGateway} answers={CHECK_ANSWERS} />
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1"
                disabled={checking}
                onClick={closeModal}
              >
                {tr("signSection_close")}
              </Button>
            </div>
            <Button
              type="button"
              size="lg"
              className="sm:flex-1"
              aria-busy={checking}
              disabled={checking}
              onClick={checkPayment}
            >
              {checking ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {tr("signSection_checkStatus")}
            </Button>
          </footer>
        </ChromeDialogContent>
      </Dialog>

      {/* ── Paid, not filed yet ── */}
      {/*
        The gateway confirmed the payment but the backend could not file the case (its
        scrutiny or court-routing rules refused it). The backend retries only briefly, so
        the copy promises nothing beyond when to look again: checking again asks it to file, and support is the way
        out when that keeps failing. Pay stays closed while the draft holds the payment.
      */}
      <Dialog
        open={modal === "not-filed" && !!unfiledPayment}
        onOpenChange={(open) => {
          if (!open && !checking) closeModal();
        }}
      >
        <ChromeDialogContent
          mobileSheet
          showCloseButton={false}
          className="gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <OutcomeHeader
            compact
            titleFrom="dialog"
            tone="info"
            still={!notFiledFresh}
            title={tr("signSection_paymentReceivedCaseNotFiledYet")}
            body={tr("signSection_youDoNotNeedToPayAgainCheck")}
          />

          <div className="flex flex-col gap-4 p-6">
            {/* The amount is the first fact, on the same columns as the rest. The tick
                follows the number, so the value still starts on the value column: the bank
                confirmed it, whatever the court says. The label already says "paid", so the
                tick is decorative. */}
            <OutcomeSummary still={!notFiledFresh}>
              <DescriptionList>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_amountPaid")}</DescriptionTerm>
                  <DescriptionDetails className="inline-flex items-center gap-2 font-semibold tabular-nums">
                    {unfiledPayment ? money(unfiledPayment.amount) : "—"}
                    {unfiledPayment ? <StatusMark size={14} tone="success" still /> : null}
                  </DescriptionDetails>
                </DescriptionRow>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_paymentReference")}</DescriptionTerm>
                  <DescriptionDetails>
                    {unfiledPayment ? (
                      <Identifier
                        value={unfiledPayment.ref}
                        label={tr("signSection_paymentReferenceLabel")}
                      />
                    ) : (
                      "—"
                    )}
                  </DescriptionDetails>
                </DescriptionRow>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_paidOn")}</DescriptionTerm>
                  <DescriptionDetails className="tabular-nums">
                    {unfiledPayment ? <DateTimeValue iso={unfiledPayment.at} /> : "—"}
                  </DescriptionDetails>
                </DescriptionRow>
                {unfiledPayment?.checkedAt ? (
                  <DescriptionRow className="border-hairline">
                    <DescriptionTerm>{tr("signSection_lastChecked")}</DescriptionTerm>
                    <DescriptionDetails className="tabular-nums">
                      <DateTimeValue iso={unfiledPayment.checkedAt} />
                    </DescriptionDetails>
                  </DescriptionRow>
                ) : null}
              </DescriptionList>
            </OutcomeSummary>
            {/* The way out, anchored as its own row under the facts (owner, 2026-12-09). It
                says when to use it, so the header only has to answer why this window opened. */}
            <Button
              asChild
              variant="ghost"
              className="h-auto w-full items-start justify-start gap-3 rounded-xl border-hairline px-4 py-3 text-body-compact"
            >
              <Link href="/support">
                <LifeBuoyIcon aria-hidden className="mt-0.5 text-muted-foreground" />
                <span className="flex min-w-0 flex-col items-start gap-0.5 text-left whitespace-normal">
                  {tr("signSection_contactSupport")}
                  <span className="font-normal text-muted-foreground">
                    {tr("signSection_ifTheCaseIsStillNotFiled")}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="mt-0.5 ml-auto text-muted-foreground" />
              </Link>
            </Button>
          </div>

          <footer className="flex shrink-0 flex-col gap-3 border-t border-hairline bg-surface-sunken px-6 pt-4 pb-[calc(--spacing(4)+env(safe-area-inset-bottom))] sm:flex-row sm:items-center">
            {/* The sandbox flask rides beside Close, so a phone keeps two rows. */}
            <div className="flex items-center gap-3 sm:contents">
              <GatewayResultMenu
                value={gateway === "success" ? "success" : "paid-not-filed"}
                onChange={setGateway}
                answers={FILING_CHECK_ANSWERS}
                labels={{
                  success: tr("gatewayResultMenu_getsFiled"),
                  "paid-not-filed": tr("gatewayResultMenu_stillNotFiled"),
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1"
                disabled={checking}
                onClick={closeModal}
              >
                {tr("signSection_close")}
              </Button>
            </div>
            <Button
              type="button"
              size="lg"
              className="sm:flex-1"
              aria-busy={checking}
              disabled={checking}
              onClick={checkFiling}
            >
              {checking ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {tr("signSection_checkAgain")}
            </Button>
          </footer>
        </ChromeDialogContent>
      </Dialog>

      {/* ── Payment successful ── */}
      <Dialog open={modal === "success"} onOpenChange={(open) => !open && closeModal()}>
        <ChromeDialogContent
          mobileSheet
          showCloseButton={false}
          className="gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          {/* The filing's outcome takes over the window (skill `feedback-states`). */}
          <OutcomeHeader
            compact
            titleFrom="dialog"
            title={
              filedOnCheck ? tr("signSection_complaintFiled") : tr("signSection_paymentSuccessful")
            }
            body={tr("signSection_yourCaseFileIsComplete")}
          />

          <div className="flex flex-col gap-4 p-6">
            {/* The amount is the first fact, as in every payment window, ticked like the
                paid-but-not-filed one; every value starts on the same column. */}
            <OutcomeSummary>
              <DescriptionList>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_amountPaid")}</DescriptionTerm>
                  <DescriptionDetails className="inline-flex items-center gap-2 font-semibold tabular-nums">
                    {money(sign.paidAmount ?? bill.total)}
                    <StatusMark size={14} tone="success" still />
                  </DescriptionDetails>
                </DescriptionRow>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_caseFileNumber")}</DescriptionTerm>
                  <DescriptionDetails className="flex flex-wrap items-center gap-2">
                    {sign.caseFileNumber ? (
                      <Identifier
                        value={sign.caseFileNumber}
                        label={tr("signSection_caseFileNumberLabel")}
                      />
                    ) : (
                      <span className="tabular-nums">—</span>
                    )}
                    {copyLinkShown ? (
                      <Button type="button" variant="ghost" onClick={copyLink}>
                        <CopyIcon data-icon="inline-start" aria-hidden />
                        {copied ? tr("signSection_copied") : tr("signSection_copyLink")}
                      </Button>
                    ) : null}
                  </DescriptionDetails>
                </DescriptionRow>
                <DescriptionRow className="border-hairline">
                  <DescriptionTerm>{tr("signSection_paymentReference")}</DescriptionTerm>
                  <DescriptionDetails>
                    {sign.paymentRef ? (
                      <Identifier
                        value={sign.paymentRef}
                        label={tr("signSection_paymentReferenceLabel")}
                      />
                    ) : (
                      "—"
                    )}
                  </DescriptionDetails>
                </DescriptionRow>
              </DescriptionList>
            </OutcomeSummary>
          </div>

          {/* The warm band every outcome dialog closes on. */}
          <footer className="flex shrink-0 flex-col gap-3 border-t border-hairline bg-surface-sunken px-6 pt-4 pb-[calc(--spacing(4)+env(safe-area-inset-bottom))] sm:flex-row">
            <Button asChild variant="outline" size="lg" className="sm:flex-1">
              <Link href={FILINGS_HOME}>{tr("signSection_backToDashboard")}</Link>
            </Button>
            {pdf.download ? (
              <DownloadPdfButton
                size="lg"
                className="sm:flex-1"
                onDownload={pdf.download}
                downloading={pdf.downloading}
              >
                {tr("signSection_downloadPdf")}
              </DownloadPdfButton>
            ) : null}
          </footer>
        </ChromeDialogContent>
      </Dialog>

      {/* ── Leaving with signatures on the sheet ── */}
      <ConfirmDialog
        open={leaveTo !== null}
        onOpenChange={(open) => {
          if (!open) setLeaveTo(null);
        }}
        title={
          anySigned
            ? tr("signSection_goingBackVoidsTheSignatures")
            : tr("signSection_goingBackRecallsTheRequests")
        }
        description={
          onPaper
            ? tr("signSection_theSignedCopyYouUploadedWas")
            : anySigned
              ? `The parties were asked to sign this version of the complaint. Editing the case makes it a different document, so ${
                  everyone.filter((s) => s.status === "signed").length === 1
                    ? "the signature already collected is"
                    : "the signatures already collected are"
                } discarded, the outstanding requests are withdrawn, and everyone is asked again.`
              : tr("signSection_thePartiesHaveAlreadyBeenAsked")
        }
        confirmLabel={
          anySigned ? tr("signSection_goBackAndReSign") : tr("signSection_goBackAndRecall")
        }
        cancelLabel={tr("signSection_stayHere")}
        icon={PenOffIcon}
        onConfirm={confirmLeave}
      />

      {/* ── Sending re-signed corrections back to scrutiny ── */}
      <ConfirmDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        title={tr("signSection_sendTheseCorrectionsToScrutiny")}
        description={tr("signSection_theReSignedComplaintGoesBack")}
        confirmLabel={tr("signSection_sendToScrutiny")}
        cancelLabel={tr("signSection_notYet")}
        destructive={false}
        icon={SendIcon}
        onConfirm={() => void sendBack()}
      />

      {/* ── And back the other way ── */}
      <ConfirmDialog
        open={digitalSwitchOpen}
        onOpenChange={setDigitalSwitchOpen}
        title={tr("signSection_eSignInsteadTitle")}
        description={
          sign.signedCopy
            ? tr("signSection_theCopyYouUploadedIsRemoved")
            : tr("signSection_theSignaturesCollectedOnTheCopy")
        }
        confirmLabel={tr("signSection_eSignInstead")}
        cancelLabel={tr("signSection_keepThePhysicalDocument")}
        icon={FileXIcon}
        onConfirm={() => void backToDigital()}
      />
    </>
  );
}

/*
 * A date and time that may wrap only between the two ("Wed 9 Dec," / "2:18 pm"). Kept
 * on one line it would widen its value column on a phone and push that row's value off
 * the column the other rows share.
 */
function DateTimeValue({ iso }: { iso: string }) {
  const [day, time] = dateTime(iso).split(", ");
  if (!time) return day;
  return (
    <>
      <span className="whitespace-nowrap">{day},</span>{" "}
      <span className="whitespace-nowrap">{time}</span>
    </>
  );
}
