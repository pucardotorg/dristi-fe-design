"use client";

/**
 * **Signing, as one window with stages — the act, not a menu beside it.**
 *
 * Everything the filer *does* about signatures happens here: the decision that sends this
 * complaint out to the other parties, their own signature on it, and the paper path for a
 * complaint that will be signed by hand instead. The Sign step's rail keeps the roster
 * and nothing else, because a decision that puts work in other people's queues does not
 * belong in side navigation (owner, 2026-09-23: *"I feel a little uncomfortable with the
 * fact that all of this is driven by a side tab"*).
 *
 * It is built on the product's staged-overlay pattern (`components/chrome/staged-overlay`)
 * — the same frame the court-side acts use — so the chrome holds still, the stage travels,
 * and an outcome resolves in the scene it happened in rather than in a second window.
 *
 * ## One choice, one press
 *
 * Every question here is asked as a card that *does the thing*: the card names the route
 * and what it costs everyone else, and pressing it commits to that route. A radio group
 * plus a separate button below asks the same question twice, which is what the owner read
 * as overcomplicated (2026-09-23) — and the cards were the shape that was right in the
 * first place.
 *
 * ## The stages
 *
 * `choose` — e-signing, as the one card, saying what it does to the other parties; paper
 *   is a link beneath it for when e-signing has not worked (owner, 2026-10-06).
 * `fallback` — what went wrong with e-signing, one reason, then continue to the upload.
 *   Nothing changes until they continue, so looking costs nothing.
 * `sign` — the link is out; now the filer's own instrument, Aadhaar OTP or their DSC.
 * `otp` / `dsc` — that instrument, doing its one job.
 * `done` — what just happened, resolving in the same scene as the act.
 * `paper` — the printed copy coming back. Each complainant (or their PoA holder or
 *   representative) confirms by OTP on their own device, through a link sent by SMS, and
 *   records their oath there where the state asks for one (`SIG-05`, `OTH-3`). The OTP is
 *   never entered here — unless the person at this keyboard is that complainant, on their
 *   own device already. On a filing saved to the backend case, the copy is uploaded to the
 *   case (`case-paper-signing.ts`), the backend texts every signatory on its package their
 *   link and code, and the rows follow its confirmations, read again every few seconds.
 * `uploaded` — the same, settled.
 * `oath` — a complainant's oath, with their e-signature or their own confirmation
 *   (`oath-capture`). Advocates never take one.
 * `sworn` — the oath, settled.
 *
 * On a filing saved to the backend case, the cards are the ways the backend offers, and
 * both sign for real: Aadhaar OTP through C-DAC (`startAadhaar` below), a DSC through the
 * signing utility on this computer (`startDsc`), and so does paper (`receiveSignedCopy`).
 * Everything else here writes to the draft and nothing more: the links to other parties
 * send no message, and every screen that stands in for a real service says so in place.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  ClockIcon,
  FileTextIcon,
  FlaskConicalIcon,
  SignatureIcon,
  UploadIcon,
} from "lucide-react";

import { DiscardQuestion, useDiscardGuard } from "@/components/chrome/discard-guard";
import { StagedOverlay, useStagedFlow } from "@/components/chrome/staged-overlay";
import { IS_SANDBOX, isNotIntegratedError } from "@/lib/data/source";
import { AADHAAR_SIGNING_METHOD, DSC_SIGNING_METHOD, type SigningMethod } from "@/lib/esign/types";
import {
  beginCaseEsign,
  beginSandboxEsign,
  listSigningMethods,
  readEsignAttempt,
  retryCaseEsign,
  signCaseWithDsc,
} from "@/lib/filing/case-esign";
import { reopensAt, retriesSameAttempt, type EsignOutcome } from "@/lib/filing/esign-outcome";
import { ESIGN_RETURN_PATH } from "@/lib/esign/esign-flow";
import {
  confirmPaperAsSandbox,
  isPdfFile,
  paperProgress,
  resendPaperLink,
  uploadPaperCopy,
} from "@/lib/filing/case-paper-signing";
import { signingRules } from "@/lib/filing/config";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { storeUpload } from "@/lib/filing/data";
import { discardStoredFile, formatBytes, getFileBlob } from "@/lib/filing/files";
import { useFilingSettings } from "@/lib/filing/use-filing-settings";
import { useProfile } from "@/lib/filing/profile";
import {
  advocateMobileIssue,
  confirmerSlot,
  filingAdvocateMobile,
  isOutstanding,
  oathTakerName,
  phoneConfirmers,
  signatories,
} from "@/lib/filing/selectors";
import { useFiling } from "@/lib/filing/store";
import { useComplaintDownload } from "@/lib/filing/use-complaint-download";
import type {
  OathVideo,
  PackageSignatory,
  PaperFallbackReason,
  PhoneConfirmer,
  SignInstrument,
  SigningPackage,
  StoredFileRef,
} from "@/lib/filing/types";
import { OutcomeHeader, StatusLine } from "@/components/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useMobileConflictMessage } from "@/components/filing/mobile-field";
import { SectionNotice } from "@/components/filing/notices";
import { OathCapture } from "@/components/filing/oath-capture";
import {
  PaperSignersStage,
  PaperUploadStage,
  type OtpCheck,
  type OtpSend,
  type PaperProblem,
} from "@/components/filing/paper-signing-stages";
import { notify, useRefusal } from "@/components/feedback";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import {
  PaperFallbackLink,
  PaperFallbackQuestion,
  paperFallbackReasons,
} from "@/components/filing/paper-fallback";
import {
  ChoiceCard,
  DscLookup,
  InstrumentChoice,
  OtpEntry,
  SettledCard,
  StageColumn,
  StepTrail,
  type TrailStep,
} from "@/components/filing/sign-stages";
import { pickErrorMessage, useFilePicker } from "@/components/filing/use-file-picker";
import {
  esignProblemMessage,
  esignProblemOf,
  type EsignInstrument,
  type EsignProblem,
} from "@/components/esign/esign-messages";
import { postProviderForm } from "@/components/esign/post-provider-form";
import { useFlag } from "@/components/flags/flags-provider";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "next-intl";

/** Where the window opens, decided by what has happened to the complaint so far. */
export type SignFlowStart =
  "choose" | "sign" | "fallback" | "paper" | "oath" | "status" | "attempt";

type Stage =
  | "choose"
  | "sign"
  | "otp"
  | "dsc"
  | "done"
  | "fallback"
  | "paper"
  | "uploaded"
  | "oath"
  | "sworn"
  | "attempt";

/**
 * Every stage, in the order the act moves through them — read by `useStagedFlow` for the
 * direction a stage travels. One list per starting point, because the window opens where
 * the complaint already is: a filer coming back to add their own signature has no use for
 * the decision that was made before they left, and the stage they land on has to be the
 * first in its own order.
 */
const ORDER: Record<SignFlowStart, readonly Stage[]> = {
  /* Reopened where signing stands: the roster, for a complaint already out for
     signature (the scrutiny correction screen reopens here). */
  status: [
    "done",
    "oath",
    "sworn",
    "choose",
    "sign",
    "otp",
    "dsc",
    "fallback",
    "paper",
    "upload",
    "uploaded",
  ],
  choose: [
    "choose",
    "sign",
    "otp",
    "dsc",
    "done",
    "fallback",
    "paper",
    "upload",
    "uploaded",
    "oath",
    "sworn",
  ],
  sign: [
    "sign",
    "otp",
    "dsc",
    "done",
    "fallback",
    "paper",
    "upload",
    "uploaded",
    "oath",
    "sworn",
    "choose",
  ],
  fallback: [
    "fallback",
    "paper",
    "upload",
    "uploaded",
    "oath",
    "sworn",
    "choose",
    "sign",
    "otp",
    "dsc",
    "done",
  ],
  paper: ["paper", "uploaded", "oath", "sworn", "choose", "sign", "otp", "dsc", "done", "fallback"],
  oath: ["oath", "sworn", "choose", "sign", "otp", "dsc", "done", "fallback", "paper", "uploaded"],
  /* Back from Aadhaar e-sign without a signature: the outcome first, then the way on. */
  attempt: [
    "attempt",
    "sign",
    "otp",
    "dsc",
    "done",
    "oath",
    "sworn",
    "fallback",
    "paper",
    "uploaded",
    "choose",
  ],
};

/**
 * Which scene each stage is looked at in. The two instruments and the outcome share one:
 * an act and its outcome are one beat, so the signature settles where it was made instead
 * of sliding in as a new question.
 */
const SCENES: Record<Stage, string> = {
  choose: "choose",
  sign: "sign",
  otp: "act",
  dsc: "act",
  done: "act",
  fallback: "fallback",
  paper: "paper",
  upload: "upload",
  uploaded: "upload",
  oath: "oath",
  sworn: "oath",
  attempt: "attempt",
};

/** What the window says about an attempt that came back without a signature. */
function attemptCopy(
  t: ReturnType<typeof useTranslations>,
  outcome: EsignOutcome,
): { title: string; body: string } {
  switch (outcome) {
    case "unfinished":
      return { title: t("esignOutcome_unfinishedTitle"), body: t("esignOutcome_unfinishedBody") };
    case "failed":
      return { title: t("esignOutcome_failedTitle"), body: t("esignOutcome_failedBody") };
    case "expired":
      return { title: t("esignOutcome_expiredTitle"), body: t("esignOutcome_expiredBody") };
    case "pending":
      return { title: t("esignOutcome_pendingTitle"), body: t("esignOutcome_pendingBody") };
    case "not-recorded":
      return {
        title: t("esignOutcome_notRecordedTitle"),
        body: t("esignOutcome_notRecordedBody"),
      };
  }
}

/**
 * Nothing was signed in any of them, but only two are failures. Leaving C-DAC's page is
 * the person's own choice and a lapsed request is nothing wrong: both neutral. Not heard
 * back yet is sent, not decided: info.
 */
const ATTEMPT_TONE: Record<EsignOutcome, "error" | "neutral" | "info"> = {
  unfinished: "neutral",
  failed: "error",
  expired: "neutral",
  pending: "info",
  "not-recorded": "error",
};

/** How a signature names what made it — the whole line, not a fragment. */
const INSTRUMENT_LABEL: Record<SignInstrument, string> = {
  aadhaar: "Signed with Aadhaar OTP",
  dsc: "Signed with a DSC",
  paper: "Signed on paper",
  otp: "Signed with mobile OTP",
};

export function SignFlowDialog({
  open,
  start,
  onOpenChange,
  onDownload,
  statusActions,
  completeNote,
  unlocks,
  outcome,
  justSigned,
  esignOutcome,
  onCommit,
  onSigned,
  signingPackage,
  onSigningPackage,
  onRefreshPackage,
}: {
  open: boolean;
  /** Where to open — computed by the step from the draft, once, as the window opens. */
  start: SignFlowStart;
  /**
   * Runs when a way to sign is chosen ("Sign digitally", or "Continue to upload" after the
   * reason), before the window moves on: Sign locks the backend case here. Answers an error
   * message to stay on the choice and show, or `null` to go on.
   */
  onCommit?: (mode: CommitMode) => Promise<string | null>;
  /**
   * A signature was just made and recorded on the backend case from inside the window (a
   * DSC). Sign reads the package again here; the window shows the outcome once it settles.
   */
  onSigned?: (instrument: SignInstrument) => Promise<void>;
  onOpenChange: (open: boolean) => void;
  /** Save the backend's complaint PDF, for signing on paper; without it there is none to save. */
  onDownload?: () => void;
  /** The status stage's footer, in place of Done — a host's own controls (the scrutiny
   *  correction screen: reminder, sandbox, then the send). */
  statusActions?: React.ReactNode;
  /** The roster's footnote once everyone has signed, where "pay the court fee" is not
   *  what comes next (a corrected complaint goes back to scrutiny). */
  completeNote?: string;
  /** What waits on the outstanding signatures, as the footnotes name it: the court fee
   *  in a filing, the send back to scrutiny in a correction. */
  unlocks?: string;
  /** What the host has done since, shown on the roster in place of the signing outcome —
   *  the corrections sent to scrutiny. */
  outcome?: { title: string; headline: string; footnote: string };
  /** Opened on the outcome of a signature just made elsewhere (back from Aadhaar e-sign). */
  justSigned?: SignInstrument;
  /** Opened on an Aadhaar e-sign attempt that came back without a signature (`attempt`). */
  esignOutcome?: EsignOutcome;
  /**
   * The backend case's signing package, when this filing signs there. On paper its
   * signatories confirm the uploaded copy from their own phones, and the rows follow it.
   */
  signingPackage?: SigningPackage | null;
  /** The package the backend answered an upload with, for the host to keep. */
  onSigningPackage?: (pkg: SigningPackage) => void;
  /** Read the package again, to see confirmations made on other phones. */
  onRefreshPackage?: () => Promise<SigningPackage | null>;
}) {
  /* A fresh opening is a fresh act: the body remounts so it starts on the stage the
     complaint is actually at, with nothing typed into it from last time. */
  const [opening, setOpening] = React.useState(0);
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpen.current) setOpening((n) => n + 1);
    wasOpen.current = open;
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <SignFlowBody
          key={`${opening}:${start}`}
          start={start}
          onClose={() => onOpenChange(false)}
          onDownload={onDownload}
          statusActions={statusActions}
          completeNote={completeNote}
          unlocks={unlocks}
          outcome={outcome}
          justSigned={justSigned}
          esignOutcome={esignOutcome}
          onCommit={onCommit}
          onSigned={onSigned}
          signingPackage={signingPackage}
          onSigningPackage={onSigningPackage}
          onRefreshPackage={onRefreshPackage}
        />
      ) : null}
    </Dialog>
  );
}

/** How often the paper stage reads the confirmations made on other phones. */
const PAPER_REFRESH_MS = 10_000;

/** The two ways to sign a choice in this window commits to. */
export type CommitMode = "digital" | "upload";

function SignFlowBody({
  start,
  onClose,
  onDownload,
  statusActions,
  completeNote,
  unlocks = "The court fee opens",
  outcome,
  justSigned,
  esignOutcome,
  onCommit,
  onSigned,
  signingPackage,
  onSigningPackage,
  onRefreshPackage,
}: {
  start: SignFlowStart;
  onClose: () => void;
  onDownload?: () => void;
  statusActions?: React.ReactNode;
  completeNote?: string;
  unlocks?: string;
  outcome?: { title: string; headline: string; footnote: string };
  justSigned?: SignInstrument;
  esignOutcome?: EsignOutcome;
  onCommit?: (mode: CommitMode) => Promise<string | null>;
  onSigned?: (instrument: SignInstrument) => Promise<void>;
  signingPackage?: SigningPackage | null;
  onSigningPackage?: (pkg: SigningPackage) => void;
  onRefreshPackage?: () => Promise<SigningPackage | null>;
}) {
  const t = useTranslations();
  const { draft, update, hrefFor, flush } = useFiling();
  const { profile } = useProfile();
  const conflictMessage = useMobileConflictMessage();
  const { pick, input } = useFilePicker();
  const complaint = useComplaintDownload(draft);
  const [printed, setPrinted] = React.useState(false);
  const copy = {
    state: complaint.state,
    got: printed || complaint.state.status === "done",
    onGet: () => {
      if (complaint.download) return void complaint.download();
      onPrint();
      setPrinted(true);
    },
    printOnly: !complaint.download,
  };
  const flow = useStagedFlow<Stage>({
    order: ORDER[start],
    scene: SCENES,
    /* The window is already rising; a stage that rises inside it is one gesture twice. */
    arrival: "forward",
  });
  /* Opened on the roster and never left it: the outcome is already true, so it stands
     still. Once the person moves on and acts, coming back to it is news again. */
  const [leftOpening, setLeftOpening] = React.useState(false);
  if (!leftOpening && flow.stage !== ORDER[start][0]) setLeftOpening(true);

  const sign = draft.sign;

  /* ── who signs ─────────────────────────────────────────────────────────── */
  const { complainants, advocates } = React.useMemo(
    () => signatories(draft, profile),
    [draft, profile],
  );
  const everyone = React.useMemo(() => [...complainants, ...advocates], [complainants, advocates]);
  const yous = everyone.filter((s) => s.you);
  const youSigned = yous.length > 0 && yous.every((s) => s.status === "signed");
  const pending = everyone.filter((s) => s.status === "pending").length;
  /** Signatures and oaths still to come — what the court fee waits on. */
  const outstanding = everyone.filter(isOutstanding).length;
  /** Complainants not at this keyboard whose oath is still to come, by their own link. */
  const othersOwingOath = complainants.filter((s) => !s.you && s.oathTaken === false);

  /*
   * The second act, after the signature — a complainant's, where the state asks for one
   * (`OTH-3`); an advocate's slot carries none. One person can stand for more than one
   * complainant; one oath is recorded for each slot they sign in.
   */
  const yourOathSlots = yous.filter((s) => s.oathTaken !== undefined);
  const oathYours = signingRules().oath && yourOathSlots.length > 0;
  const oathOwed = oathYours && yourOathSlots.some((s) => !s.oathTaken);
  const yourOath: OathVideo | null =
    yourOathSlots.map((s) => sign.oaths[s.id]?.video).find(Boolean) ?? null;
  /** Who is recording: the person the complaint names for the slot, else the account. */
  const oathName =
    (yourOathSlots[0] ? oathTakerName(draft, yourOathSlots[0].id) : "") ||
    profile?.name.trim() ||
    "";
  /** A PoA holder swears for someone else, and the step says whom. */
  const oathFor = (() => {
    const c = draft.complainants.find((x) => `sig-c-${x.id}` === yourOathSlots[0]?.id);
    return c && c.type === "individual" && c.poa === "yes" ? c.name.trim() || undefined : undefined;
  })();
  const onPaperPath = start === "paper" || sign.mode === "upload";
  /** Whether paper can be chosen here (`FF_SIGNED_COPY_UPLOAD`). */
  const paperOffered = useFlag("FF_SIGNED_COPY_UPLOAD");
  /** The two acts, named for an advocate before the first one starts. */
  const trail = (current: "sign" | "oath"): TrailStep[] =>
    onPaperPath
      ? paperTrail(current === "oath" ? "oath" : "upload")
      : [
          { label: t("signFlowDialog_eSign"), state: current === "sign" ? "current" : "done" },
          { label: t("signFlowDialog_oath"), state: current === "oath" ? "current" : "next" },
        ];
  /** The paper path's acts: the copy signed, then uploaded and confirmed, then the
   *  filer's own oath where they owe one. */
  const paperTrail = (current: "paper" | "upload" | "oath"): TrailStep[] => {
    const steps: { key: "paper" | "upload" | "oath"; label: string }[] = [
      { key: "paper", label: t("signFlowDialog_getItSigned") },
      { key: "upload", label: t("signFlowDialog_uploadAndConfirm") },
      ...(oathYours ? [{ key: "oath" as const, label: t("signFlowDialog_oath") }] : []),
    ];
    const at = steps.findIndex((s) => s.key === current);
    return steps.map((s, i) => ({
      label: s.label,
      state: i < at ? "done" : i === at ? "current" : "next",
    }));
  };
  const otherSigners = Math.max(0, everyone.length - yous.length);
  const others =
    otherSigners === 1
      ? t("signFlowDialog_theOtherParty")
      : t("signFlowDialog_theOtherOtherSignersParties", { otherSigners: String(otherSigners) });
  const have = otherSigners === 1 ? "has" : "have";

  /* ── the filer's own signature ─────────────────────────────────────────── */
  const [otp, setOtp] = React.useState("");
  const [resent, setResent] = React.useState(false);
  const [dscFound, setDscFound] = React.useState(false);
  const [signedWith, setSignedWith] = React.useState<SignInstrument | null>(justSigned ?? null);
  const resendTimer = React.useRef<number | null>(null);

  /* ── turning to paper ──────────────────────────────────────────────────── */
  /* A filer who already gave a reason and stepped back sees it picked, not a blank —
     unless it is one the list no longer offers. */
  const fallbackReasons = paperFallbackReasons(otherSigners);
  const [fallbackReason, setFallbackReason] = React.useState<PaperFallbackReason | "">(() => {
    const saved = sign.paperFallback?.reason;
    return saved && fallbackReasons.some((r) => r.id === saved) ? saved : "";
  });
  const [fallbackNote, setFallbackNote] = React.useState(sign.paperFallback?.note ?? "");
  /** "Other" says what went wrong: the court's server takes it only with a note (SIG-10). */
  const fallbackGiven =
    fallbackReason !== "" && (fallbackReason !== "other" || fallbackNote.trim() !== "");
  /** Requests already out on the digital path, which turning to paper withdraws. */
  const requested = sign.mode === "digital" && sign.requestedAt !== null;
  const anySigned = sign.mode === "digital" && everyone.some((s) => s.status === "signed");

  /* ── the uploaded copy ─────────────────────────────────────────────────── */
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  /** Each confirmer's OTP: whether it went out from this window, as typed, and checked. */
  const [sends, setSends] = React.useState<Record<string, OtpSend>>({});
  const [otps, setOtps] = React.useState<Record<string, string>>({});
  const [checks, setChecks] = React.useState<Record<string, OtpCheck>>({});
  /** Submit pressed with something missing: the first missing thing takes the focus. */
  const submitRefusal = useRefusal();
  const [submitTried, setSubmitTried] = React.useState(false);
  const [submitRefused, setSubmitRefused] = React.useState<string | null>(null);
  const [openRows, setOpenRows] = React.useState<ReadonlySet<string>>(new Set());
  /* A code part-typed is the one thing here a close would lose: every signature, upload
     and request is kept on the complaint as it happens. "I'll sign later" is a choice,
     not a mistake, and stays a plain close. */
  const guard = useDiscardGuard(
    (flow.stage === "otp" && otp.length > 0) ||
      (flow.stage === "upload" &&
        Object.entries(otps).some(
          ([id, typed]) => typed.length > 0 && !(sign.signedCopy && sign.confirmed[id]),
        )),
    onClose,
  );
  React.useEffect(
    () => () => {
      if (resendTimer.current) window.clearTimeout(resendTimer.current);
    },
    [],
  );

  /*
   * A DSC is read off the signer's own machine, not from us, and the utility takes a
   * beat to answer. The stage says it is looking rather than presenting a certificate it
   * never went to find.
   */
  React.useEffect(() => {
    if (flow.stage !== "dsc" || dscFound) return;
    const timer = window.setTimeout(() => setDscFound(true), 1100);
    return () => window.clearTimeout(timer);
  }, [flow.stage, dscFound]);

  /** Whether this opening of the window sent the links out — `choose` was passed through. */
  const [sentThisOpening, setSentThisOpening] = React.useState(false);

  const mobileTail = (profile?.mobile ?? "").replace(/\D/g, "").slice(-4);
  const certHolder = (profile?.name ?? "").trim();

  const confirmRows = React.useMemo(() => phoneConfirmers(draft), [draft]);
  /* The upload waits on every OTP, not on the oaths: those come later, by link. */
  const allConfirmed =
    confirmRows.length > 0 && confirmRows.every((p) => confirmedOnCopy(draft, p));
  /* A row with no number when the paper stage first showed it keeps its field after a
     number is typed, so the row does not change shape under the person typing. */
  const missingNumbers = confirmRows.filter((p) => !hasSendableNumber(p)).map((p) => p.id);
  const [needsNumber, setNeedsNumber] = React.useState<ReadonlySet<string>>(
    () => new Set(missingNumbers),
  );
  if (missingNumbers.some((id) => !needsNumber.has(id))) {
    setNeedsNumber(new Set([...needsNumber, ...missingNumbers]));
  }
  const advocateMobile = filingAdvocateMobile(profile);
  const conflictFor = (confirmerId: string) => {
    const clash = confirmerMobileConflict(draft, confirmerId);
    return clash ? conflictMessage(clash.other, clash.onPoaHolderField) : undefined;
  };
  /** Every confirmer has a whole number of their own, so each OTP can be sent. */
  const numbersReady =
    confirmRows.length > 0 &&
    confirmRows.every(
      (p) =>
        hasSendableNumber(p) &&
        !conflictFor(p.id) &&
        !advocateMobileIssue(p.mobile, advocateMobile),
    );
  /**
   * Where the state asks for an oath, each complainant not at this keyboard gets their
   * oath link with their OTP, so they can record it while the copy is scanned (owner,
   * 2026-12-10). The filer's own oath follows the upload, here.
   */
  const getsOathLink = (p: PhoneConfirmer) =>
    signingRules().oath && !yous.some((s) => s.id === confirmerSlot(p.id));
  const oathRecorded = (p: PhoneConfirmer) => !!sign.oaths[confirmerSlot(p.id)];
  /** The link still has a use: their oath is not in yet. */
  const oathLinkDue = (p: PhoneConfirmer) => getsOathLink(p) && !oathRecorded(p);

  /* ── acts ──────────────────────────────────────────────────────────────── */

  /** The host's step for a chosen way to sign (locking the case) is running, or failed. */
  const [commit, setCommit] = React.useState<
    { status: "idle" } | { status: "running" } | { status: "failed"; message: string }
  >({ status: "idle" });
  /** Run the host's step; `true` when the window may go on. */
  const committed = async (mode: CommitMode): Promise<boolean> => {
    if (!onCommit) return true;
    setCommit({ status: "running" });
    const message = await onCommit(mode);
    setCommit(message ? { status: "failed", message } : { status: "idle" });
    return message === null;
  };
  const committing = commit.status === "running";

  /**
   * The commitment, made by pressing the card that describes it. The draft stops being
   * private here: every other signatory is asked, by link, to sign this exact document.
   */
  const chooseDigital = async () => {
    if (everyone.length === 0 || committing) return;
    if (!(await committed("digital"))) return;
    const now = new Date().toISOString();
    update((d) => {
      d.sign.mode = "digital";
      d.sign.paperFallback = null;
      d.sign.requestedAt = now;
      // Everyone but the people at this keyboard — "you" sign here, not by link.
      d.sign.notified = Object.fromEntries(everyone.filter((s) => !s.you).map((s) => [s.id, now]));
    });
    setSentThisOpening(true);
    flow.go(yous.length > 0 ? "sign" : "done");
  };

  /**
   * Paper instead, once the filer has said why. Nothing is sent to anyone, and anything
   * already outstanding is recalled — the printed copy has to carry every signature by
   * hand regardless. A draft already on paper (one from before this question existed)
   * only gains the reason; its copy and confirmations stay where they are.
   */
  const continueToPaper = async () => {
    if (!fallbackReason || !fallbackGiven || committing) return;
    if (!(await committed("upload"))) return;
    const now = new Date().toISOString();
    const note = fallbackReason === "other" ? fallbackNote.trim() : "";
    const paperFallback = { reason: fallbackReason, ...(note ? { note } : {}), at: now };
    const alreadyOnPaper = sign.mode === "upload";
    update((d) => {
      d.sign.paperFallback = paperFallback;
      if (alreadyOnPaper) return;
      d.sign.mode = "upload";
      d.sign.requestedAt = null;
      d.sign.signed = {};
      d.sign.confirmed = {};
      // Nothing goes out yet: each OTP is sent from its row, at the upload.
      d.sign.notified = {};
    });
    setSentThisOpening(false);
    setUploadError(null);
    flow.go("paper");
  };

  /*
   * Real e-signing, for a filing saved on the backend case. The cards are the ways the
   * backend offers (`GET /esign/methods`), read when this stage opens.
   *
   * "Aadhaar OTP" leaves the app: the backend opens a signing attempt on the case's current
   * signing copy and the browser posts its form to C-DAC in this tab. The OTP is entered on
   * C-DAC's page, and the result comes back to the landing route, which records it and
   * returns here.
   *
   * "My DSC" stays here: the DSC utility on this computer signs (asking for the token's PIN
   * in its own window), the backend checks and stores the signature, it is recorded on the
   * case, and the window moves to its outcome once Sign has read the package again.
   *
   * A scrutiny correction (a demo) keeps the simulated signatures below.
   */
  const caseEsign = !!draft.caseId && !draft.scrutinyReturn;

  /* ── paper, on the backend case ────────────────────────────────────────── */
  const paper = paperProgress(signingPackage);
  /* Whether each signer confirms the copy by OTP (`ui_efiling.paper_signing_confirmation_on`).
     Off, the upload itself signs the complaint. A copy already up that still waits on
     confirmations is confirmed whatever the setting says here: the backend asked for them,
     and a setting this tab could not read must not leave the filer with nothing to do. */
  const { paperSigningConfirmation = false } = useFilingSettings();
  const confirming = caseEsign
    ? paperSigningConfirmation || (paper.uploaded && !paper.complete)
    : paperSigningConfirmation;
  const [uploadingCopy, setUploadingCopy] = React.useState(false);
  /** The signatory whose link and code were just sent again. */
  const [paperResent, setPaperResent] = React.useState<string | null>(null);
  const [paperRowError, setPaperRowError] = React.useState<{
    id: string;
    message: string;
  } | null>(null);
  /** What a refused paper call says: "not connected yet" as itself, else the court's reason. */
  const paperProblem = (error: unknown): string =>
    isNotIntegratedError(error)
      ? t("signFlowDialog_paperNotConnected")
      : caseFilingErrorMessage(error);

  const resendPaper = async (caseParticipantId: string) => {
    const caseId = draft.caseId;
    if (!caseId) return;
    setPaperRowError(null);
    try {
      await resendPaperLink(caseId, caseParticipantId);
      setPaperResent(caseParticipantId);
    } catch (error) {
      setPaperRowError({ id: caseParticipantId, message: paperProblem(error) });
    }
  };

  /** Sandbox only: what the signatory's own link would do, then the rows read it. */
  const sandboxConfirm = async (caseParticipantId: string) => {
    const caseId = draft.caseId;
    if (!caseId) return;
    setPaperRowError(null);
    try {
      await confirmPaperAsSandbox(caseId, caseParticipantId);
      await onRefreshPackage?.();
    } catch (error) {
      setPaperRowError({ id: caseParticipantId, message: paperProblem(error) });
    }
  };

  /* Each signatory confirms on their own phone, so the rows read the package again while
     the copy waits on them. */
  const watchingConfirmations =
    caseEsign && confirming && flow.stage === "paper" && paper.uploaded && !paper.complete;
  React.useEffect(() => {
    if (!watchingConfirmations || !onRefreshPackage) return;
    const timer = window.setInterval(() => void onRefreshPackage(), PAPER_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [watchingConfirmations, onRefreshPackage]);
  const [esign, setEsign] = React.useState<
    | { status: "idle" }
    | { status: "opening" }
    | { status: "dsc-signing" }
    | { status: "blocked"; problem: EsignProblem; instrument: EsignInstrument; detail?: string }
  >({ status: "idle" });
  const esignBusy = esign.status === "opening" || esign.status === "dsc-signing";

  const [methods, setMethods] = React.useState<
    | { status: "loading" }
    | { status: "ready"; offered: SigningMethod[] }
    | { status: "failed"; problem: EsignProblem }
  >({ status: "loading" });
  const onInstrumentStage = flow.stage === "sign";
  React.useEffect(() => {
    if (!caseEsign || !onInstrumentStage || methods.status !== "loading") return;
    const controller = new AbortController();
    listSigningMethods(controller.signal).then(
      (offered) => {
        if (!controller.signal.aborted) setMethods({ status: "ready", offered });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setMethods({ status: "failed", problem: esignProblemOf(error).problem });
        }
      },
    );
    return () => controller.abort();
  }, [caseEsign, onInstrumentStage, methods.status]);
  const offers = (method: string) =>
    methods.status === "ready" && methods.offered.some((m) => m.method === method);

  /** A new attempt on the signed-in person's next box, and off to C-DAC with it. */
  const openNewAttempt = async (caseId: string) => {
    const started = await beginCaseEsign(caseId, draft, profile, AADHAAR_SIGNING_METHOD);
    if (started.kind !== "redirect") {
      // An Aadhaar attempt the backend answers with DSC fields can't be posted to C-DAC.
      const problem = started.kind === "client-signature" ? "bad-provider" : started.kind;
      setEsign({ status: "blocked", problem, instrument: "aadhaar" });
      return;
    }
    // Remembered before the page leaves: C-DAC opens in this tab, and a person who comes
    // back without finishing (the browser's Back) returns to a Sign step that would not
    // otherwise know an attempt is open.
    update((d) => {
      d.sign.esignAttempt = {
        transactionId: started.transactionId,
        startedAt: new Date().toISOString(),
        expiresAt: started.expiresAt,
      };
    });
    await flush();
    // Kept "opening" while the browser leaves for the provider.
    postProviderForm(started.form);
  };

  /** Sandbox only: the same trip for a draft with no backend case (`beginSandboxEsign`). */
  const openSandboxAttempt = async () => {
    const started = await beginSandboxEsign(draft.id);
    if (!started) {
      setEsign({ status: "blocked", problem: "bad-provider", instrument: "aadhaar" });
      return;
    }
    update((d) => {
      d.sign.esignAttempt = {
        transactionId: started.transactionId,
        startedAt: new Date().toISOString(),
        expiresAt: started.expiresAt,
      };
    });
    await flush();
    postProviderForm(started.form);
  };

  /** A new attempt: on the backend case, or the sandbox's stand-in for a sample draft. */
  const openAttempt = async () => {
    if (draft.caseId) await openNewAttempt(draft.caseId);
    else if (IS_SANDBOX) await openSandboxAttempt();
  };

  /** Sandbox only: Aadhaar e-sign through the stand-in C-DAC page, from any draft. */
  const trySandboxAttempt = async () => {
    if (esignBusy) return;
    setEsign({ status: "opening" });
    try {
      await openSandboxAttempt();
    } catch (error) {
      blockedBy(error);
    }
  };

  const blockedBy = (error: unknown) =>
    setEsign({ status: "blocked", instrument: "aadhaar", ...esignProblemOf(error) });

  const startAadhaar = async () => {
    const caseId = draft.caseId;
    if (!caseId || esignBusy) return;
    setEsign({ status: "opening" });
    try {
      await openNewAttempt(caseId);
    } catch (error) {
      blockedBy(error);
    }
  };

  /*
   * "Try again" on an attempt C-DAC closed without a signature: the same transaction, sent
   * to C-DAC again through the backend's retry, so the backend keeps one attempt per
   * signature rather than a new one each time (backend team, 2026-12-02). Signed at C-DAC
   * but not added to the case: only the recording is tried again. An attempt left by the
   * browser's Back (still PENDING, which the retry refuses), a lapsed one, or a backend
   * without the retry connected yet starts a new attempt (`retriesSameAttempt`).
   */
  const tryAgain = async () => {
    const id = sign.esignAttempt?.transactionId;
    if ((!draft.caseId && !IS_SANDBOX) || esignBusy) return;
    if (attemptOutcome === "not-recorded" && id) {
      router.replace(`${ESIGN_RETURN_PATH}?transaction_id=${encodeURIComponent(id)}`);
      return;
    }
    setEsign({ status: "opening" });
    try {
      if (!id || !attemptOutcome || !retriesSameAttempt(attemptOutcome)) {
        await openAttempt();
        return;
      }
      let form: Awaited<ReturnType<typeof retryCaseEsign>>;
      try {
        form = await retryCaseEsign(id);
      } catch (error) {
        if (!isNotIntegratedError(error)) throw error;
        await openAttempt();
        return;
      }
      if (!form) {
        setEsign({ status: "blocked", problem: "bad-provider", instrument: "aadhaar" });
        return;
      }
      // The attempt on the draft is still this one; kept "opening" while the page leaves.
      postProviderForm(form);
    } catch (error) {
      blockedBy(error);
    }
  };

  /*
   * An attempt that came back without a signature. "Try again" sends it to C-DAC again
   * (`tryAgain`); the paper path stays one press away. Closing the window is how the person stops: there is no
   * separate "Stop signing", because the open attempt is the backend's to let go of.
   */
  const [attemptOutcome, setAttemptOutcome] = React.useState<EsignOutcome | null>(
    esignOutcome ?? null,
  );
  const [checking, setChecking] = React.useState(false);
  /** C-DAC has not reported yet: ask the backend again, on the person's word. */
  const checkAgain = async () => {
    const id = sign.esignAttempt?.transactionId;
    if (!id || checking) return;
    setChecking(true);
    try {
      const now = await readEsignAttempt(id);
      if (now === "finish") {
        // Signed: the landing route records it and comes back here on "Signature added".
        router.replace(`${ESIGN_RETURN_PATH}?transaction_id=${encodeURIComponent(id)}`);
        return;
      }
      // Still open: C-DAC has not reported, so the window keeps saying so.
      if (now !== "unfinished") setAttemptOutcome(now);
    } catch (error) {
      setEsign({ status: "blocked", instrument: "aadhaar", ...esignProblemOf(error) });
    } finally {
      setChecking(false);
    }
  };

  /*
   * Left by the browser's Back: the attempt stays open at the backend, which refuses a new
   * one for the same signer until it expires (backend, 2026-12-11). Until then the window
   * says when Aadhaar e-sign reopens; at that time it reads the attempt again, which by
   * then has usually lapsed ("expired", with its own Try again).
   */
  const [now, setNow] = React.useState(() => new Date());
  const reopen = attemptOutcome ? reopensAt(attemptOutcome, sign.esignAttempt, now) : null;
  const reopenTime = reopen?.getTime() ?? null;
  const openAttemptId = sign.esignAttempt?.transactionId ?? null;
  React.useEffect(() => {
    if (reopenTime === null || !openAttemptId) return;
    const timer = window.setTimeout(
      () => {
        setNow(new Date());
        readEsignAttempt(openAttemptId).then(
          (then) => {
            if (then !== "unfinished" && then !== "finish") setAttemptOutcome(then);
          },
          // Unread: the button is back either way, and the backend answers the press.
          () => undefined,
        );
      },
      Math.max(0, reopenTime - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [reopenTime, openAttemptId]);

  const startDsc = async () => {
    const caseId = draft.caseId;
    if (!caseId || esignBusy) return;
    setEsign({ status: "dsc-signing" });
    try {
      const started = await beginCaseEsign(caseId, draft, profile, DSC_SIGNING_METHOD);
      if (started.kind !== "client-signature") {
        // A DSC attempt the backend answers with a provider form has no utility to go to.
        const problem = started.kind === "redirect" ? "bad-provider" : started.kind;
        setEsign({ status: "blocked", problem, instrument: "dsc" });
        return;
      }
      if (!(await signCaseWithDsc(started.attempt))) {
        setEsign({ status: "blocked", problem: "other", instrument: "dsc" });
        return;
      }
      await onSigned?.("dsc");
      setEsign({ status: "idle" });
      setSignedWith("dsc");
      flow.go("done");
    } catch (error) {
      setEsign({ status: "blocked", instrument: "dsc", ...esignProblemOf(error) });
    }
  };

  /** One person's own signature, by the instrument in their own hands. */
  const signYou = (instrument: "aadhaar" | "dsc") => {
    if (yous.length === 0) return;
    const at = new Date().toISOString();
    update((d) => {
      for (const s of yous) d.sign.signed[s.id] = { at, with: instrument };
    });
    setSignedWith(instrument);
    flow.go("done");
  };

  const resendOtp = () => {
    setResent(true);
    if (resendTimer.current) window.clearTimeout(resendTimer.current);
    resendTimer.current = window.setTimeout(() => setResent(false), 2500);
  };

  /** OTPs sent or confirmed on the attached copy: replacing or removing it voids them. */
  const otpsInPlay =
    !!sign.signedCopy &&
    (confirmationsOnCopy(draft) > 0 ||
      Object.values(sends).some((send) => send.status !== "unsent"));
  const [copyQuestion, setCopyQuestion] = React.useState<"replace" | "remove" | null>(null);
  const otpsVoided = () => notify.neutral(t("paperSigningStages_earlierOtpsVoid"));

  const resetOtpRows = () => {
    setSends({});
    setOtps({});
    setChecks({});
    setOpenRows(new Set());
  };

  const receiveSignedCopy = async (file: File) => {
    const previous = sign.signedCopy;
    // The court takes the copy as a PDF only. With confirmations it goes to the case at
    // once: it texts every signatory, and a new copy starts their confirmations over.
    // Without, it is only held here, so a wrong file can still be replaced: uploading it
    // signs the complaint, so that waits for "Submit as fully signed".
    if (caseEsign && !isPdfFile(file)) {
      setUploadError(t("signFlowDialog_signedCopyMustBePdf"));
      return;
    }
    const caseId = caseEsign && confirming ? draft.caseId : undefined;
    if (caseId) {
      setUploadingCopy(true);
      try {
        onSigningPackage?.(await uploadPaperCopy(caseId, file, sign.paperFallback));
      } catch (error) {
        setUploadError(paperProblem(error));
        return;
      } finally {
        setUploadingCopy(false);
      }
      setPaperResent(null);
    }
    let ref: StoredFileRef;
    try {
      ref = await storeUpload(file);
    } catch {
      setUploadError(t("signFlowDialog_weCouldntStoreThatFileIn"));
      return;
    }
    update((d) => attachSignedCopy(d, ref));
    /* The OTPs confirmed the copy that is gone: every row starts again on this one. */
    resetOtpRows();
    if (previous) discardStoredFile(previous.id);
    if (voids) otpsVoided();
  };

  /** Back to the empty upload: the copy goes, and every OTP sent or confirmed on it. */
  const removeSignedCopy = () => {
    const previous = sign.signedCopy;
    const voids = otpsInPlay;
    update(detachSignedCopy);
    resetOtpRows();
    setUploadError(null);
    if (previous) discardStoredFile(previous.id);
    if (voids) otpsVoided();
  };

  /* Asked first when OTPs are in play (owner, 2026-12-10): the confirmations are the work
     of other people, and would have to be taken again. */
  const replaceSignedCopy = () => (otpsInPlay ? setCopyQuestion("replace") : chooseSignedCopy());
  const askRemoveSignedCopy = () => (otpsInPlay ? setCopyQuestion("remove") : removeSignedCopy());

  const chooseSignedCopy = () => {
    setUploadError(null);
    pick((file, error) => {
      if (error) {
        setUploadError(pickErrorMessage(error));
        return;
      }
      if (file) void receiveSignedCopy(file);
    });
  };

  /** The case repository's answer, as this window shows it. */
  const problemOf = (error: unknown): PaperProblem => {
    if (isNotIntegratedError(error)) {
      console.warn(String(error));
      return { kind: "not-connected" };
    }
    return { kind: "failed", message: caseFilingErrorMessage(error) };
  };

  /** A number added in the paper stage's row, to the field the Complainant section edits. */
  const setMobile = (confirmerId: string, mobile: string) => {
    update((d) => setConfirmerMobile(d, confirmerId, mobile));
  };

  const setCheck = (id: string, check: OtpCheck) => setChecks((all) => ({ ...all, [id]: check }));

  /** The OTP is checked as its sixth digit goes in; a confirmation is the OTP's tail. */
  const typeOtp = (person: PhoneConfirmer, value: string) => {
    setOtps((all) => ({ ...all, [person.id]: value }));
    if (value.length < 6) {
      setCheck(person.id, { status: "idle" });
      return;
    }
    void checkOtp(person, value);
  };

  const checkOtp = async (person: PhoneConfirmer, value: string) => {
    const tail = person.mobile.replace(/\D/g, "").slice(-4);
    setCheck(person.id, { status: "checking" });
    let right: boolean;
    try {
      right = await verifyConfirmationOtp(draft, person, value);
    } catch (error) {
      setCheck(person.id, { status: "problem", problem: problemOf(error) });
      return;
    }
    if (!right) {
      setCheck(person.id, { status: "wrong" });
      return;
    }
    update((d) => {
      d.sign.confirmed[person.id] = { mobileTail: tail, at: new Date().toISOString() };
    });
    /* The digits stay in the locked boxes: the row keeps its height as it confirms. */
    setCheck(person.id, { status: "idle" });
  };

  /**
   * Send this person's OTP, with their oath link where one is due, from their row: the
   * filer sends it when the person is there to read it out, so it has not aged through
   * the scan and upload. Sending again replaces the one typed so far.
   */
  const sendPaperOtp = async (person: PhoneConfirmer) => {
    const before = sends[person.id] ?? { status: "unsent" };
    if (before.status === "sending") return;
    setSends((all) => ({ ...all, [person.id]: { status: "sending" } }));
    /* A fresh OTP is the answer to "send it": the row's error steps aside for the time. */
    setOpenRows((rows) => new Set([...rows].filter((id) => id !== person.id)));
    setOtps((all) => ({ ...all, [person.id]: "" }));
    setCheck(person.id, { status: "idle" });
    try {
      await sendConfirmationOtps(draft, [person]);
    } catch (error) {
      setSends((all) => ({ ...all, [person.id]: before }));
      setCheck(person.id, { status: "problem", problem: problemOf(error) });
      return;
    }
    const at = new Date().toISOString();
    if (oathLinkDue(person)) {
      update((d) => {
        d.sign.notified[confirmerSlot(person.id)] = at;
      });
    }
    setSends((all) => ({
      ...all,
      [person.id]: { status: "sent", at, again: before.status === "sent" },
    }));
  };

  const finishPaper = () => {
    update((d) => {
      d.sign.mode = "upload";
    });
    flow.go("uploaded");
  };

  /** With no confirmation asked: send the held copy to the case, which signs everyone. */
  const uploadAndSign = async () => {
    const caseId = draft.caseId;
    const held = sign.signedCopy;
    if (!caseId || !held) return;
    setUploadError(null);
    const blob = await getFileBlob(held.id);
    if (!blob) {
      setUploadError(t("signFlowDialog_chooseTheSignedCopyAgain"));
      return;
    }
    setUploadingCopy(true);
    let pkg: SigningPackage;
    try {
      pkg = await uploadPaperCopy(
        caseId,
        new File([blob], held.name, { type: blob.type || "application/pdf" }),
        sign.paperFallback,
      );
    } catch (error) {
      setUploadError(paperProblem(error));
      return;
    } finally {
      setUploadingCopy(false);
    }
    onSigningPackage?.(pkg);
    // The backend asked for confirmations after all: the rows show, and Submit waits.
    if (paperProgress(pkg).complete) finishPaper();
  };

  /**
   * An uploaded copy is the complaint *after* every party has signed it, so it settles
   * the whole sheet rather than the uploader's own row — and each complainant's OTP is
   * in before this can be pressed. The oaths do not hold it up: their links went out
   * with the OTPs.
   */
  const submitSignedCopy = () => {
    // On the backend case the last confirmation signed everyone already, or, with no
    // confirmation asked, uploading the copy does now; Sign marks the roster from the package.
    if (caseEsign) {
      if (paper.complete) {
        finishPaper();
        return;
      }
      if (!confirming) void uploadAndSign();
      return;
    }
    if (!sign.signedCopy || (paperSigningConfirmation && !allConfirmed)) return;
    const at = new Date().toISOString();
    update((d) => {
      for (const s of everyone) d.sign.signed[s.id] = { at, with: "paper" };
      d.sign.mode = "upload";
    });
    flow.go("uploaded");
  };

  /** One oath, written to every complainant slot this person signs in. */
  const saveOath = (video: OathVideo) => {
    const at = new Date().toISOString();
    update((d) => {
      for (const s of yourOathSlots) {
        d.sign.oaths[s.id] = { at, video, by: oathTakerName(draft, s.id, oathName) };
      }
    });
  };
  const afterOath = () => flow.go("sworn");

  /* ── the window ────────────────────────────────────────────────────────── */

  const baseTitle = {
    choose: t("signFlowDialog_howWillThisComplaintBeSigned"),
    sign: t("signFlowDialog_addYourESignature"),
    otp: t("signFlowDialog_enterTheOtp"),
    dsc: t("signFlowDialog_signWithYourDsc"),
    /* Reopened with everyone in, nothing was just added or sent out. */
    done: signedWith
      ? t("signFlowDialog_signatureAdded")
      : outstanding === 0
        ? t("signFlowDialog_everyoneHasSigned")
        : youSigned
          ? t("signFlowDialog_signatureAdded")
          : t("signFlowDialog_outForSignature"),
    fallback: t("signFlowDialog_unableToESign"),
    paper: t("signFlowDialog_getItSignedOnPaper"),
    upload: t("signFlowDialog_getItSignedOnPaper"),
    uploaded: t("signFlowDialog_signedCopyAccepted"),
    oath: t("signFlowDialog_takeYourOath"),
    sworn: t("signFlowDialog_oathRecorded"),
    attempt: attemptOutcome ? attemptCopy(t, attemptOutcome).title : "",
  }[flow.stage];
  /* Once the host has acted (sent to scrutiny), the roster stages say so. */
  const settledStage = flow.stage === "done" || flow.stage === "sworn";
  const title = outcome && settledStage ? outcome.title : baseTitle;
  const settledOrUploaded =
    flow.stage === "done" ||
    flow.stage === "uploaded" ||
    flow.stage === "sworn" ||
    flow.stage === "attempt";
  /* How many have signed, on the roster's label row now that the header steps aside. */
  const signedCount = (
    <Badge variant={pending === 0 ? "success" : "secondary"}>
      {pending === 0 ? <CheckIcon aria-hidden /> : null}
      {t("signFlowDialog_valueOfLengthSigned", {
        value: String(everyone.length - pending),
        length: String(everyone.length),
      })}
    </Badge>
  );

  const description = {
    choose:
      everyone.length > 1
        ? `All ${everyone.length} signatories sign the same way.`
        : t("signFlowDialog_chooseHowThisComplaintIsSigned"),
    sign: t("signFlowDialog_eitherOneIsYourOwnSignature"),
    otp: mobileTail
      ? `Sent to your Aadhaar-linked mobile ending ${mobileTail}.`
      : t("signFlowDialog_sentToYourAadhaarLinkedMobile"),
    dsc: t("signFlowDialog_yourCertificateHasToBePlugged"),
    done: null,
    fallback: t(
      paperSigningConfirmation
        ? "signFlowDialog_eSigningIsQuickerForEveryone"
        : "signFlowDialog_eSigningIsQuickerUploadTheSignedCopy",
    ),
    paper: null,
    upload: null,
    uploaded: null,
    oath: t("signFlowDialog_recordYourselfReadingTheOathIt"),
    sworn: null,
    attempt: null,
  }[flow.stage];

  const footer = {
    choose: null,
    sign: (
      <Button type="button" variant="ghost" onClick={onClose}>
        {t("signFlowDialog_illSignLater")}
      </Button>
    ),
    otp: (
      <>
        <Button type="button" variant="outline" onClick={() => flow.go("sign")}>
          {t("common_back")}
        </Button>
        <Button type="button" disabled={otp.length < 6} onClick={() => signYou("aadhaar")}>
          {t("signFlowDialog_verifyAndSign")}
        </Button>
      </>
    ),
    dsc: (
      <>
        <Button type="button" variant="outline" onClick={() => flow.go("sign")}>
          {t("common_back")}
        </Button>
        <Button type="button" disabled={!dscFound} onClick={() => signYou("dsc")}>
          {t("signFlowDialog_signWithThisCertificate")}
        </Button>
      </>
    ),
    done:
      youSigned && oathOwed ? (
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("signFlowDialog_illTakeItLater")}
          </Button>
          <Button type="button" onClick={() => flow.go("oath")}>
            {t("signFlowDialog_continueToTheOath")}
          </Button>
        </>
      ) : statusActions ? (
        statusActions
      ) : (
        <Button type="button" onClick={onClose}>
          {t("signFlowDialog_done")}
        </Button>
      ),
    fallback: (
      <>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            start === "fallback" ? onClose() : flow.go(start === "attempt" ? "attempt" : "choose")
          }
        >
          {t("signFlowDialog_keepESigning")}
        </Button>
        <Button
          type="button"
          disabled={!fallbackGiven || committing}
          onClick={() => void continueToPaper()}
        >
          {t("signFlowDialog_continueOnPaper")}
        </Button>
      </>
    ),
    paper: (
      <>
        <Button type="button" variant="outline" onClick={() => flow.go("choose")}>
          {t("signFlowDialog_chooseAnotherWay")}
        </Button>
        <Button
          type="button"
          disabled={
            uploadingCopy ||
            (caseEsign
              ? confirming
                ? !paper.complete
                : !paper.complete && !sign.signedCopy
              : !sign.signedCopy || (paperSigningConfirmation && !allConfirmed))
          }
          onClick={submitSignedCopy}
        >
          {t("signFlowDialog_submitAsFullySigned")}
        </Button>
      </>
    ),
    upload: (
      <>
        <Button type="button" variant="outline" onClick={() => flow.go("paper")}>
          {t("common_back")}
        </Button>
        <Button type="button" onClick={submitSignedCopy}>
          {t("signFlowDialog_submitSignedComplaint")}
        </Button>
      </>
    ),
    uploaded:
      youSigned && oathOwed ? (
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("signFlowDialog_illTakeItLater")}
          </Button>
          <Button type="button" onClick={() => flow.go("oath")}>
            {t("signFlowDialog_continueToTheOath")}
          </Button>
        </>
      ) : (
        (statusActions ?? (
          <Button type="button" onClick={onClose}>
            {t("signFlowDialog_done")}
          </Button>
        ))
      ),
    oath: (
      <>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("signFlowDialog_illTakeItLater")}
        </Button>
        <Button type="button" disabled={!yourOath} onClick={afterOath}>
          {t("signFlowDialog_submitOath")}
        </Button>
      </>
    ),
    // The oath settles on the same roster, so the host's controls follow it here too.
    sworn: statusActions ?? (
      <Button type="button" onClick={onClose}>
        {t("signFlowDialog_done")}
      </Button>
    ),
    attempt:
      attemptOutcome === "pending" ? (
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("signFlowDialog_illSignLater")}
          </Button>
          <Button type="button" disabled={checking} onClick={() => void checkAgain()}>
            {checking ? <Spinner data-icon="inline-start" aria-hidden /> : null}
            {t("esignOutcome_checkAgain")}
          </Button>
        </>
      ) : (
        <>
          {paperOffered ? (
            <Button type="button" variant="outline" onClick={() => flow.go("fallback")}>
              {t("esignOutcome_uploadASignedCopyInstead")}
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={esign.status === "opening" || reopen !== null}
            onClick={() => void tryAgain()}
          >
            {esign.status === "opening" ? <Spinner data-icon="inline-start" aria-hidden /> : null}
            {attemptOutcome === "unfinished"
              ? t("esignOutcome_continueWithAadhaarESign")
              : t("esignOutcome_tryAgain")}
          </Button>
        </>
      ),
  }[flow.stage];

  /** Said on the stage the choice was made on, while the host locks the case or after it failed. */
  const commitStatus =
    commit.status === "running" ? (
      <p role="status" className="flex items-center gap-3 text-body-compact text-muted-foreground">
        <Spinner className="size-5" />
        {t("signFlowDialog_preparingTheCopyToSign")}
      </p>
    ) : commit.status === "failed" ? (
      <SectionNotice variant="warning" announce="polite" still={false}>
        {commit.message}
      </SectionNotice>
    ) : null;

  return (
    <>
      {input}
      <StagedOverlay
        mobileSheet
        {...guard.contentProps}
        {...guard.outsideProps}
        className="sm:max-w-2xl"
        title={title}
        titleRef={flow.titleRef}
        /* The settled stages take the window over: mark, then title (owner, Oct 29). */
        outcome={settledOrUploaded}
        description={description}
        sceneKey={flow.sceneKey}
        motion={flow.motion}
        footer={footer}
      >
        {flow.stage === "attempt" && attemptOutcome ? (
          <>
            <OutcomeHeader
              tone={ATTEMPT_TONE[attemptOutcome]}
              icon={attemptOutcome === "expired" ? ClockIcon : SignatureIcon}
              titleFrom="dialog"
              focusTitle
              title={title}
              body={
                reopen
                  ? t("esignOutcome_unfinishedWaitBody", {
                      time: new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(reopen),
                    })
                  : attemptCopy(t, attemptOutcome).body
              }
              surface="card"
            />
            {esign.status === "blocked" ? (
              <div className="mx-auto w-full max-w-xl px-4 pb-4 sm:px-6 sm:pb-6">
                <SectionNotice variant="warning" announce="polite" still={false}>
                  {esignProblemMessage(t, esign.problem, {
                    instrument: esign.instrument,
                    detail: esign.detail,
                  })}
                </SectionNotice>
              </div>
            ) : null}
          </>
        ) : flow.stage === "choose" ? (
          <StageColumn>
            {commitStatus}
            <ChoiceCard
              title={t("signFlowDialog_signDigitally")}
              tone="bg-brand-muted text-brand-muted-foreground"
              icon={<SignatureIcon className="size-5" />}
              onClick={() => void chooseDigital()}
            >
              {t("signFlowDialog_youSignTheComplaintWithYour")}
              {otherSigners > 0 ? (
                <>
                  {" "}
                  {others} {have === "has" ? "gets" : "get"} a link on the mobile number given in
                  the complaint.
                </>
              ) : null}
            </ChoiceCard>

            {paperOffered ? <PaperFallbackLink onClick={() => flow.go("fallback")} /> : null}
          </StageColumn>
        ) : flow.stage === "fallback" ? (
          <StageColumn>
            {/* Said before the act, in the window that does it: other people already
                hold a request against this complaint, and paper takes it back. */}
            {requested || anySigned ? (
              <SectionNotice
                variant="warning"
                title={t("signFlowDialog_thisWithdrawsTheESignRequests")}
              >
                {otherSigners === 0
                  ? t("signFlowDialog_yourESignatureIsVoidedThe")
                  : `${others} ${have} been asked to e-sign. Continuing withdraws ${
                      otherSigners === 1 ? "that request" : "those requests"
                    }${
                      anySigned ? " and voids the signatures already collected" : ""
                    }. The copy you upload must carry every signature by hand.`}
              </SectionNotice>
            ) : null}
            <PaperFallbackQuestion
              reasons={fallbackReasons}
              value={fallbackReason}
              onChange={setFallbackReason}
              note={fallbackNote}
              onNoteChange={setFallbackNote}
            />
            {commitStatus}
          </StageColumn>
        ) : flow.stage === "sign" ? (
          <StageColumn>
            {/* Only as the outcome of "Sign digitally" in this same opening. Opened
                straight on this stage, the request went out on an earlier visit and the
                line would be stale — and could be false, if the other party has signed. */}
            {sentThisOpening && otherSigners > 0 ? (
              <SectionNotice
                variant="success"
                announce="polite"
                title={t("signFlowDialog_sentForSignature")}
              >
                {t("signFlowDialog_othersHaveALinkOnThe", { others, have })}
              </SectionNotice>
            ) : null}

            {oathYours ? <StepTrail steps={trail("sign")} /> : null}

            {esign.status === "blocked" ? (
              <SectionNotice variant="warning" announce="polite" still={false}>
                {esignProblemMessage(t, esign.problem, {
                  instrument: esign.instrument,
                  detail: esign.detail,
                })}
              </SectionNotice>
            ) : null}

            {esign.status === "opening" ||
            esign.status === "dsc-signing" ||
            (caseEsign && methods.status === "loading") ? (
              <p
                role="status"
                className="flex items-center gap-3 py-6 text-body-compact text-muted-foreground"
              >
                <Spinner className="size-5" />
                {esign.status === "opening"
                  ? t("signFlowDialog_openingAadhaarESign")
                  : esign.status === "dsc-signing"
                    ? t("signFlowDialog_waitingForYourDsc")
                    : t("signFlowDialog_checkingHowYouCanSign")}
              </p>
            ) : caseEsign && methods.status === "failed" ? (
              <div className="flex flex-col items-start gap-3">
                <SectionNotice variant="warning" announce="polite" still={false}>
                  {esignProblemMessage(t, methods.problem)}
                </SectionNotice>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMethods({ status: "loading" })}
                >
                  {t("signFlowDialog_tryAgain")}
                </Button>
              </div>
            ) : caseEsign && !offers(AADHAAR_SIGNING_METHOD) && !offers(DSC_SIGNING_METHOD) ? (
              <SectionNotice variant="warning" announce="polite" still={false}>
                {esignProblemMessage(t, "no-methods")}
              </SectionNotice>
            ) : caseEsign ? (
              <InstrumentChoice
                onAadhaar={offers(AADHAAR_SIGNING_METHOD) ? () => void startAadhaar() : undefined}
                onDsc={offers(DSC_SIGNING_METHOD) ? () => void startDsc() : undefined}
              />
            ) : (
              <InstrumentChoice
                onAadhaar={() => {
                  setOtp("");
                  flow.go("otp");
                }}
                onDsc={() => {
                  setDscFound(false);
                  flow.go("dsc");
                }}
              />
            )}

            {/* A sample draft has no backend case, so Aadhaar OTP above is the pretend OTP.
                This takes it through the stand-in C-DAC page instead, where success,
                failure, a cancel and the browser's Back can each be tried. */}
            {IS_SANDBOX && !caseEsign && esign.status !== "opening" ? (
              <Button
                type="button"
                variant="ghost"
                className="self-start text-muted-foreground"
                onClick={() => void trySandboxAttempt()}
              >
                <FlaskConicalIcon data-icon="inline-start" aria-hidden />
                {t("signFlowDialog_sandboxTryCDacsPage")}
              </Button>
            ) : null}
          </StageColumn>
        ) : flow.stage === "otp" ? (
          <StageColumn>
            <OtpEntry
              id="esign-otp"
              value={otp}
              onChange={setOtp}
              resent={resent}
              onResend={resendOtp}
            />
          </StageColumn>
        ) : flow.stage === "dsc" ? (
          <StageColumn>
            <DscLookup found={dscFound} holder={certHolder} />
          </StageColumn>
        ) : flow.stage === "done" ? (
          <SettledCard
            title={title}
            aside={signedCount}
            /* Reopened onto where signing stands: already true, so nothing plays. */
            still={start === "status" && !leftOpening}
            /* Only sent out, others still to sign: sent, not decided. */
            tone={!outcome && !(youSigned && signedWith) && outstanding !== 0 ? "info" : "success"}
            headline={
              outcome
                ? outcome.headline
                : youSigned && signedWith
                  ? INSTRUMENT_LABEL[signedWith]
                  : outstanding === 0
                    ? signingRules().oath
                      ? "Every signature and oath is in"
                      : "Every signature is in"
                    : "Sent for signature"
            }
            rows={everyone}
            footnote={
              outcome
                ? outcome.footnote
                : youSigned && oathOwed
                  ? `Your oath is next. ${unlocks} once every signature and oath is in.`
                  : outstanding === 0
                    ? (completeNote ?? "You can pay the court fee now.")
                    : `It waits under Take action until every signature${signingRules().oath ? " and oath" : ""} is in.`
            }
          />
        ) : flow.stage === "paper" ? (
          <PaperSignersStage
            trail={<StepTrail steps={paperTrail("paper")} />}
            confirmers={confirmRows}
            isYou={(id) => yous.some((s) => s.id === confirmerSlot(id))}
            needsNumber={needsNumber}
            onMobile={setMobile}
            conflictFor={conflictFor}
            advocateMobile={advocateMobile}
            oathLink={oathLinkDue}
            copy={copy}
          />
        ) : flow.stage === "upload" ? (
          <PaperUploadStage
            trail={<StepTrail steps={paperTrail("upload")} />}
            file={sign.signedCopy}
            uploadError={uploadError}
            onChoose={chooseSignedCopy}
            uploading={uploadingCopy}
            pdfOnly={caseEsign}
            confirmations={confirming}
            /* Signed on the case: the backend takes no other copy now. */
            locked={caseEsign && paper.complete}
            backendRows={
              caseEsign ? (
                <PaperSignatoryRows
                  rows={signingPackage?.signatories ?? []}
                  uploaded={paper.uploaded}
                  resent={paperResent}
                  error={paperRowError}
                  onResend={(id) => void resendPaper(id)}
                  onSandboxConfirm={IS_SANDBOX ? (id) => void sandboxConfirm(id) : undefined}
                />
              ) : undefined
            }
            total={caseEsign ? paper.total : undefined}
            rows={confirmRows}
            confirmedCount={caseEsign ? paper.confirmed : confirmedCount}
            isConfirmed={isConfirmed}
            isOtpIn={(person) => phoneConfirmed(draft, person)}
            isYou={isYouRow}
            oathOn={signingRules().oath}
            linkResent={linkResent}
            onResendLink={resendLink}
            onRecordOath={() => flow.go("oath")}
            linkFor={(person) =>
              `/sign?draft=${encodeURIComponent(draft.id)}&as=${encodeURIComponent(confirmerSlot(person.id))}`
            }
            otpFor={otpFor}
            rowOtp={rowOtp}
            rowResent={rowResent}
            onOpenRow={sendRowOtp}
            onRowOtp={setRowOtp}
            onResendRow={resendRowOtp}
            onConfirmRow={confirmRow}
            /* No number on file is a gap in the party's own section, so that is where
               it is fixed. */
            onAddNumber={() => {
              onClose();
              router.push(hrefFor("complainant"));
            }}
            onDownload={onDownload}
          />
        ) : flow.stage === "uploaded" ? (
          <SettledCard
            title={title}
            aside={signedCount}
            headline={t("signFlowDialog_signedCopyAccepted")}
            rows={everyone}
            footnote={
              outstanding === 0
                ? (completeNote ?? "You can pay the court fee now.")
                : youSigned && oathOwed
                  ? `Your oath is next. ${unlocks} once every oath is in.`
                  : othersOwingOath.length === 1
                    ? t("signFlowDialog_oathLinkToOne", {
                        name: othersOwingOath[0]?.name ?? "",
                        unlocks,
                      })
                    : t("signFlowDialog_oathLinkToEach", { unlocks })
            }
          />
        ) : flow.stage === "oath" ? (
          <StageColumn>
            <StepTrail steps={trail("oath")} />
            <OathCapture name={oathName} forWhom={oathFor} value={yourOath} onChange={saveOath} />
          </StageColumn>
        ) : (
          <SettledCard
            title={title}
            aside={signedCount}
            headline={outcome ? outcome.headline : "Oath recorded"}
            rows={everyone}
            footnote={
              outcome
                ? outcome.footnote
                : outstanding === 0
                  ? (completeNote ?? "You can pay the court fee now.")
                  : `It waits under Take action until every signature${signingRules().oath ? " and oath" : ""} is in.`
            }
          />
        )}
        <DiscardQuestion guard={guard} />
        <ConfirmDialog
          open={copyQuestion !== null}
          onOpenChange={(open) => {
            if (!open) setCopyQuestion(null);
          }}
          icon={copyQuestion === "replace" ? RefreshCwIcon : FileXIcon}
          title={
            copyQuestion === "replace"
              ? t("paperSigningStages_replaceTheSignedCopy")
              : t("paperSigningStages_removeTheSignedCopy")
          }
          description={t("paperSigningStages_otpsWillBeVoided")}
          confirmLabel={
            copyQuestion === "replace"
              ? t("paperSigningStages_replaceCopy")
              : t("paperSigningStages_removeCopy")
          }
          onConfirm={() => {
            const act = copyQuestion;
            setCopyQuestion(null);
            /* Still inside the press, so the browser lets the file picker open. */
            if (act === "replace") chooseSignedCopy();
            if (act === "remove") removeSignedCopy();
          }}
        />
      </StagedOverlay>
    </>
  );
}

/* ───────────────────────────── Stages ──────────────────────────────────── */

/**
 * The paper path: one file that already carries every signature, and each complainant's
 * own confirmation that the signature against their name is theirs.
 */
function PaperStage({
  file,
  error,
  onChoose,
  uploading = false,
  pdfOnly = false,
  confirmations = true,
  locked = false,
  backendRows,
  total,
  rows,
  confirmedCount,
  isConfirmed,
  isOtpIn,
  isYou,
  oathOn,
  linkResent,
  onResendLink,
  onRecordOath,
  linkFor,
  otpFor,
  rowOtp,
  rowResent,
  onOpenRow,
  onRowOtp,
  onResendRow,
  onConfirmRow,
  onAddNumber,
  onDownload,
}: {
  file: StoredFileRef | null;
  error: string | null;
  onChoose: () => void;
  /** The copy is on its way to the court's server. */
  uploading?: boolean;
  /** The court's server takes the copy as a PDF only. */
  pdfOnly?: boolean;
  /** Each complainant confirms the copy by OTP; off, the copy alone signs (`SIG-05`). */
  confirmations?: boolean;
  /** The copy has signed the case, so it can no longer be replaced. */
  locked?: boolean;
  /** The backend case's signatories, in place of the draft's rows (`PaperSignatoryRows`). */
  backendRows?: React.ReactNode;
  /** How many confirm, when that is not `rows.length`. */
  total?: number;
  rows: PhoneConfirmer[];
  confirmedCount: number;
  isConfirmed: (person: PhoneConfirmer) => boolean;
  /** The OTP alone is in — the oath may still be owed. */
  isOtpIn: (person: PhoneConfirmer) => boolean;
  isYou: (person: PhoneConfirmer) => boolean;
  oathOn: boolean;
  linkResent: string | null;
  onResendLink: (person: PhoneConfirmer) => void;
  onRecordOath: () => void;
  /** Sandbox: the link this person would get by SMS. */
  linkFor: (person: PhoneConfirmer) => string;
  otpFor: string | null;
  rowOtp: string;
  rowResent: string | null;
  onOpenRow: (id: string) => void;
  onRowOtp: (value: string) => void;
  onResendRow: (id: string) => void;
  onConfirmRow: (person: PhoneConfirmer) => void;
  onAddNumber: () => void;
  onDownload?: () => void;
}) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-4">
      <SectionNotice variant="warning" title={t("signFlowDialog_everyPartysSignatureShouldBeOn")}>
        {t("signFlowDialog_eachComplainantAndTheirAdvocateOn")}
      </SectionNotice>

      {file ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-hairline bg-card p-4">
          <FileTextIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-compact font-medium">{file.name}</p>
            <p className="text-body-compact text-muted-foreground tabular-nums">
              {file.ext}
              {formatBytes(file.size) ? ` · ${formatBytes(file.size)}` : ""}
            </p>
          </div>
          {locked ? null : (
            <Button type="button" variant="ghost" disabled={uploading} onClick={onChoose}>
              {uploading ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {t("signFlowDialog_replace")}
            </Button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={onChoose}
          disabled={uploading}
          className="flex w-full flex-col items-center gap-3 rounded-xl border border-dashed border-input bg-card p-6 text-center outline-none transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60"
        >
          {uploading ? (
            <Spinner className="size-8 text-muted-foreground" aria-hidden />
          ) : (
            <UploadIcon className="size-8 text-muted-foreground" aria-hidden />
          )}
          <span className="text-body-compact text-muted-foreground" aria-live="polite">
            {uploading
              ? t("signFlowDialog_uploadingSignedCopy")
              : t.rich("signFlowDialog_chooseTheSignedFileFromMy", {
                  span: (chunks) => (
                    <span className="font-medium text-primary underline underline-offset-2">
                      {chunks}
                    </span>
                  ),
                })}
          </span>
        </button>
      )}

      {error ? (
        <SectionNotice
          variant="destructive"
          announce="assertive"
          title={t("signFlowDialog_thatFileWasntAdded")}
        >
          {error}
        </SectionNotice>
      ) : null}

      <p className="text-body-compact text-muted-foreground">
        {pdfOnly
          ? t("signFlowDialog_uploadPdfMaxSize")
          : t("signFlowDialog_uploadJpgPngJpegWebpOr")}
      </p>

      {/* The rows carry their own dividers, so the header keeps the card's padding and
          the list sits inside it — a `gap` between the two left the first row 20px from
          the sentence above it and the last one 28px from the edge (owner, 2026-09-24). */}
      {confirmations ? (
        <div className="rounded-xl border border-hairline bg-card">
          <div className="flex flex-col gap-1 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-body font-semibold">
                {t("signFlowDialog_confirmEachComplainant")}
              </h3>
              <span className="text-body-compact font-medium text-muted-foreground tabular-nums">
                {t("signFlowDialog_confirmedCountOfLengthConfirmed", {
                  confirmedCount: String(confirmedCount),
                  length: String(total ?? rows.length),
                })}
              </span>
            </div>
            <p className="text-body-compact text-muted-foreground">
              {/* The court's server takes no oath with the confirmation. */}
              {oathOn && !backendRows
                ? t("signFlowDialog_eachOneGetsALinkBy")
                : t("signFlowDialog_eachOneGetsALinkBySms")}
            </p>
          </div>
          {backendRows ?? (
            <ul className="border-t border-hairline px-4">
              {rows.map((person, i) => (
                <ConfirmRow
                  key={person.id}
                  person={person}
                  index={i}
                  confirmed={isConfirmed(person)}
                  otpIn={isOtpIn(person)}
                  you={isYou(person)}
                  oathOn={oathOn}
                  linkResent={linkResent === person.id}
                  onResendLink={() => onResendLink(person)}
                  onRecordOath={onRecordOath}
                  linkHref={linkFor(person)}
                  open={otpFor === person.id}
                  otp={otpFor === person.id ? rowOtp : ""}
                  resent={rowResent === person.id}
                  onOpen={() => onOpenRow(person.id)}
                  onOtp={onRowOtp}
                  onResend={() => onResendRow(person.id)}
                  onConfirm={() => onConfirmRow(person)}
                  onAddNumber={onAddNumber}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {onDownload ? (
        <p className="flex flex-wrap items-center gap-1 text-body-compact">
          {t.rich("signFlowDialog_needTheUnsignedDocumentToSign", {
            button: (chunks) => (
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 underline"
                onClick={onDownload}
              >
                {chunks}
              </Button>
            ),
          })}
        </p>
      ) : null}
    </div>
  );
}

/* ──────────── The backend case's signatories (paper path) ──────────── */

/**
 * The signatories on the backend case's package, as it follows their confirmations of the
 * uploaded copy. Each confirms on their own phone, from the link and code the court's
 * server texts them, so a row only follows it, and can have the text sent again.
 */
function PaperSignatoryRows({
  rows,
  uploaded,
  resent,
  error,
  onResend,
  onSandboxConfirm,
}: {
  rows: PackageSignatory[];
  /** A copy is on the case, so every row has been texted. */
  uploaded: boolean;
  resent: string | null;
  error: { id: string; message: string } | null;
  onResend: (caseParticipantId: string) => void;
  /** Sandbox only: confirm as the signatory's link would. */
  onSandboxConfirm?: (caseParticipantId: string) => void;
}) {
  const t = useTranslations();
  return (
    <ul className="border-t border-hairline px-4">
      {rows.map((s, i) => (
        <li key={s.caseParticipantId} className="border-b border-hairline py-3 last:border-b-0">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-caption font-medium text-secondary-foreground tabular-nums"
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body-compact font-semibold text-foreground">{s.name}</p>
              {s.label && s.label !== s.name ? (
                <p className="text-body-compact text-muted-foreground">{s.label}</p>
              ) : null}
            </div>
            {s.confirmed ? (
              <Badge variant="success">
                <CheckIcon aria-hidden />
                {t("signFlowDialog_confirmed")}
              </Badge>
            ) : uploaded ? (
              <Badge variant="secondary">{t("signFlowDialog_waiting")}</Badge>
            ) : null}
          </div>
          {uploaded && !s.confirmed ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 ps-9 text-body-compact text-muted-foreground">
              <span>
                {resent === s.caseParticipantId
                  ? t("signFlowDialog_paperLinkSentAgain")
                  : t("signFlowDialog_paperLinkSent")}
              </span>
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 underline"
                onClick={() => onResend(s.caseParticipantId)}
              >
                {t("signFlowDialog_resendLink")}
              </Button>
              {onSandboxConfirm ? (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 underline"
                  onClick={() => onSandboxConfirm(s.caseParticipantId)}
                >
                  {t("signFlowDialog_sandboxConfirmForThem")}
                </Button>
              ) : null}
            </div>
          ) : null}
          {error?.id === s.caseParticipantId ? (
            <StatusLine tone="error" className="mt-2 ms-9">
              {error.message}
            </StatusLine>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/* ──────────────────── Phone confirmation (paper path) ──────────────────── */

/** The tail of a number, for display — the row never repeats the whole thing back. */
function mobileTailOf(mobile: string): string {
  return mobile.replace(/\D/g, "").slice(-4);
}

/**
 * One party on the uploaded copy, and the confirmation that turns "someone says they all
 * signed" into that person's own word. The OTP only proves the handset; the sentence
 * beside it is what the person is actually answering, so the two never appear apart.
 *
 * Each party confirms on their own device, through the link sent to them by SMS — the
 * OTP is never entered on the uploader's screen (`SIG-05`, handover §18.3). The one
 * exception is the uploader's own row: this is already their device. Where the state asks
 * for an oath, it is recorded with the confirmation, on the same device (`OTH-3`).
 */
function ConfirmRow({
  person,
  index,
  confirmed,
  otpIn,
  you,
  oathOn,
  linkResent,
  onResendLink,
  onRecordOath,
  linkHref,
  open,
  otp,
  resent,
  onOpen,
  onOtp,
  onResend,
  onConfirm,
  onAddNumber,
}: {
  person: PhoneConfirmer;
  index: number;
  confirmed: boolean;
  otpIn: boolean;
  you: boolean;
  oathOn: boolean;
  linkResent: boolean;
  onResendLink: () => void;
  onRecordOath: () => void;
  linkHref: string;
  open: boolean;
  otp: string;
  resent: boolean;
  onOpen: () => void;
  onOtp: (value: string) => void;
  onResend: () => void;
  onConfirm: () => void;
  onAddNumber: () => void;
}) {
  const t = useTranslations();
  const tail = mobileTailOf(person.mobile);
  const otpId = `confirm-otp-${person.id}`;

  return (
    <li className="border-b border-hairline py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-caption font-medium text-secondary-foreground tabular-nums"
        >
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body-compact font-semibold text-foreground">{person.name}</p>
          <p className="text-body-compact text-muted-foreground">
            {/* A party with no name of their own is already called "Complainant 1" above;
                repeating the role would say it twice in one row. */}
            {person.role.startsWith(person.name) ? null : `${person.role} · `}
            {tail ? (
              <span className="tabular-nums">•••• {tail}</span>
            ) : (
              t("signFlowDialog_noNumberOnFile")
            )}
          </p>
        </div>
        {/* One action or one status per row, never both — the action replaces the cue. */}
        {confirmed ? (
          <Badge variant="success">
            <CheckIcon aria-hidden />
            {t("signFlowDialog_confirmed")}
          </Badge>
        ) : !tail ? (
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 underline"
            onClick={onAddNumber}
          >
            {t("signFlowDialog_addNumber")}
          </Button>
        ) : you && otpIn && oathOn ? (
          <Button type="button" variant="outline" size="sm" onClick={onRecordOath}>
            {t("signFlowDialog_recordYourOath")}
          </Button>
        ) : you ? (
          open ? null : (
            <Button type="button" variant="outline" size="sm" onClick={onOpen}>
              {t("signFlowDialog_sendOtp")}
            </Button>
          )
        ) : (
          <Badge variant="secondary">
            {otpIn && oathOn ? t("signFlowDialog_oathPending") : t("signFlowDialog_waiting")}
          </Badge>
        )}
      </div>

      {/* Someone else's confirmation happens on their device; this row only follows it. */}
      {!you && !confirmed && tail ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 ps-9 text-body-compact text-muted-foreground">
          <span>
            {linkResent ? "Link sent again" : "Link sent by SMS"} to{" "}
            <span className="tabular-nums">•••• {tail}</span>
          </span>
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 underline"
            onClick={onResendLink}
          >
            {t("signFlowDialog_resendLink")}
          </Button>
          {IS_SANDBOX ? (
            <a
              href={linkHref}
              target="_blank"
              rel="noreferrer"
              className="text-body-compact font-medium text-primary underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t("signFlowDialog_sandboxOpenTheirLink")}
            </a>
          ) : null}
        </div>
      ) : null}

      {you && open && !otpIn && tail ? (
        <div className="mt-3 flex flex-col gap-3 rounded-lg bg-surface-sunken p-4">
          <p className="text-body-compact text-muted-foreground">
            A 6-digit OTP goes to{" "}
            <strong className="font-semibold text-foreground tabular-nums">•••• {tail}</strong>.
            Entering it confirms that{" "}
            <strong className="font-semibold text-foreground">{person.name}</strong> has signed this
            complaint{oathOn ? ". Your oath is recorded next" : ""}.
          </p>

          <div className="flex flex-col gap-2">
            <Label htmlFor={otpId} className="text-body-compact">
              {t("signFlowDialog_enterOtp")}
            </Label>
            <InputOTP
              id={otpId}
              maxLength={6}
              value={otp}
              onChange={onOtp}
              containerClassName="gap-2"
              // Opening a row reveals the field below the fold; focus follows the action
              // so it scrolls into view and a keyboard user lands on it.
              autoFocus
            >
              <InputOTPGroup className="gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot
                    key={i}
                    index={i}
                    className="size-10 rounded-lg border border-input"
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 underline"
              onClick={onResend}
            >
              {resent ? t("signFlowDialog_sentAgain") : t("signFlowDialog_resendOtp")}
            </Button>
            <Button type="button" size="sm" disabled={otp.length < 6} onClick={onConfirm}>
              {t("signFlowDialog_confirm")}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
