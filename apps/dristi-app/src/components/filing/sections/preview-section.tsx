"use client";

/**
 * Preview — everything the filing contains, twice over.
 *
 * "Synopsis" is the readable summary, one card per section, each with a Review control
 * that takes you to that section to change it. "Court document" is the same filing as the
 * court will receive it (shared with Sign — see ./preview/court-document).
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckIcon,
  FlaskConicalIcon,
  PencilLineIcon,
  PrinterIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { joinDot, todayIso } from "@/lib/filing/format";
import { IS_SANDBOX } from "@/lib/data/source";
import { fillRequiredForSandbox } from "@/lib/filing/sample-drafts";
import { CASE_TYPE, COURT } from "@/lib/filing/options";
import { useProfile } from "@/lib/filing/profile";
import {
  incompleteSections,
  sectionComplete,
  signatories,
  witnessEntered,
} from "@/lib/filing/selectors";
import { signStepLocked } from "@/lib/filing/sign-readiness";
import { notify } from "@/components/feedback";
import { prepareCaseForSigning } from "@/lib/filing/case-esign";
import { getCaseFilingRepository } from "@/lib/filing/data";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { getStep, neighbours, WALK_ORDER, type StepId } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import type { FilingDraft, StoredFileRef } from "@/lib/filing/types";
import { FilePreviewDialog } from "@/components/filing/upload/file-preview-dialog";
import { SlotThumbnail, ThumbnailWell } from "@/components/filing/upload/thumbnail";
import {
  participantSteps,
  stepForValidationField,
  type ValidationError,
} from "@/lib/filing/validation";
import {
  SectionsToFinishList,
  UnplacedDetails,
  useFinishTitle,
  type SectionToFinish,
} from "@/components/filing/sections-to-finish";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionRow,
  DescriptionTerm,
} from "@/components/ui/description-list";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FilingFooter } from "@/components/filing/filing-footer";
import { withMissing } from "@/components/filing/missing-fields";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { FormCard } from "@/components/filing/form-card";
import { SectionNotice } from "@/components/filing/notices";
import { CourtDocument } from "@/components/filing/sections/preview/court-document";
import { ComplaintPdf } from "@/components/filing/sections/preview/complaint-pdf";
import {
  NOT_PROVIDED,
  accusedSummaries,
  affidavitHtml,
  htmlToParagraphs,
  adrLabel,
  advocateSummaries,
  amountClaimedText,
  chequeSummaries,
  complainantSummaries,
  complainantSummary,
  debitSummaries,
  documentSummary,
  finalReliefText,
  interimReliefText,
  jurisdictionSummary,
  mandateSummary,
  noticeSummaries,
  noticeSummary,
  otherDetailsText,
  totalChequeText,
  totalTransferText,
  witnessSummaries,
} from "@/components/filing/sections/preview/derive";
import { useCourtText } from "@/components/court/court-provider";
import { useTranslations } from "next-intl";
import { translateText } from "@/i18n/translate-text";

/* ───────────────────────────── Key-value rows ──────────────────────── */

type Row = {
  term: string;
  value: React.ReactNode;
  /** The PRD marks it optional, so an empty value is not a gap. */
  optional?: boolean;
};

/** Whether the card the rows sit in still needs something: only then is "Required" said. */
const CardIncomplete = React.createContext(false);

/** True for a moment after the footer's count is pressed: the unfinished cards light up. */
const CardsFlash = React.createContext(false);

/**
 * A section card on Preview: its anchor (the footer's count scrolls to the first incomplete
 * one) and whether it is incomplete, which its rows read. The scroll margin clears the
 * sticky top bar (and the Sections bar on a phone) with a gutter to spare. When the count
 * is pressed, every unfinished card takes a warning ring for a moment, so arriving says
 * which cards are the ones to fix (owner, 2026-12-02).
 */
function PreviewCard({
  id,
  incomplete,
  children,
}: {
  id: string;
  incomplete: boolean;
  children: React.ReactNode;
}) {
  const flash = React.useContext(CardsFlash) && incomplete;
  return (
    <div
      id={id}
      className={cn(
        "scroll-mt-36 rounded-xl ring-0 ring-warning transition-[box-shadow] duration-500 motion-reduce:transition-none sm:scroll-mt-20",
        flash && "ring-2",
      )}
    >
      <CardIncomplete.Provider value={incomplete}>{children}</CardIncomplete.Provider>
    </div>
  );
}

const cardId = (key: string) => `preview-card-${key}`;

/** "Required", at the end of a row whose answer is still empty: the card header's status style. */
function RequiredTag() {
  const t = useTranslations();
  return (
    <span className="flex shrink-0 items-center gap-1 text-caption font-medium text-warning-ink">
      <TriangleAlertIcon className="size-3.5" aria-hidden />
      {t("formField_requiredError")}
    </span>
  );
}

function KeyValues({ rows }: { rows: Row[] }) {
  const incomplete = React.useContext(CardIncomplete);
  return (
    <DescriptionList>
      {rows.map((r, i) => (
        /* Phone: the label over its value, the way every fact on a phone card reads in
           this product. Side by side, a 7rem label column left an address five lines
           of a 150px column. From `sm` up the two columns stand as designed. */
        <DescriptionRow
          key={`${r.term}-${i}`}
          className="max-sm:grid-cols-1 max-sm:gap-0.5 max-sm:border-hairline max-sm:py-2.5"
        >
          <DescriptionTerm className="text-body-compact text-muted-foreground max-sm:text-caption">
            {r.term}
          </DescriptionTerm>
          {/* A gap reads where it is (owner, 2026-12-01): an empty answer says "Not provided"
              where every value sits, and a required one also carries "Required" at the
              row's end, where each card puts its status. An empty optional answer has only
              "Not provided". A finished card has no gaps, so it never says "Required". */}
          <DescriptionDetails
            className={cn(
              "text-body-compact tabular-nums",
              r.value === NOT_PROVIDED
                ? "font-normal text-muted-foreground"
                : "font-medium text-foreground",
            )}
          >
            {r.value === NOT_PROVIDED && incomplete && !r.optional ? (
              <span className="flex items-start justify-between gap-3">
                {r.value}
                <RequiredTag />
              </span>
            ) : (
              r.value
            )}
          </DescriptionDetails>
        </DescriptionRow>
      ))}
    </DescriptionList>
  );
}

/** A named sub-record inside a card — "Advocate 1", "Cheque 2". */
function SubBlock({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-caption font-medium text-muted-foreground">{title}</p>
      <KeyValues rows={rows} />
    </div>
  );
}

/** Opens the read-only panel for a section. Changing anything happens in the section. */
function ReviewButton({ section, onClick }: { section: string; onClick: () => void }) {
  const t = useTranslations();
  return (
    <>
      <Button type="button" variant="outline" onClick={onClick} className="max-sm:hidden">
        <PencilLineIcon data-icon="inline-start" aria-hidden />
        {t.rich("previewSection_reviewSection", {
          section,
          span: (chunks) => <span className="sr-only">{chunks}</span>,
        })}
      </Button>
      {/* Phone: the DS small button, so a long section title keeps its line. */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onClick}
        className="h-10 sm:hidden"
      >
        <PencilLineIcon data-icon="inline-start" aria-hidden />
        {t.rich("previewSection_reviewSection", {
          section,
          span: (chunks) => <span className="sr-only">{chunks}</span>,
        })}
      </Button>
    </>
  );
}

/**
 * Whether a section has everything the court needs, said once per card. Only the
 * unfinished ones take colour — nine green ticks would drown the one status that matters.
 */
function SectionState({ complete }: { complete: boolean }) {
  const t = useTranslations();
  return complete ? (
    <span className="flex items-center gap-1 text-caption font-medium text-muted-foreground">
      <CheckIcon className="size-3.5" aria-hidden />
      {t("previewSection_complete")}
    </span>
  ) : (
    <span className="flex items-center gap-1 text-caption font-medium text-warning-ink">
      <TriangleAlertIcon className="size-3.5" aria-hidden />
      {t("previewSection_incomplete")}
    </span>
  );
}

/**
 * Opens an unfinished section with what is still empty marked (`missing-fields.tsx`). No
 * question first: like the "sections incomplete" rows, naming the section is the choice.
 */
function FixButton({ section, href }: { section: string; href: string }) {
  const t = useTranslations();
  const label = t.rich("previewSection_fixSection", {
    section,
    span: (chunks) => <span className="sr-only">{chunks}</span>,
  });
  return (
    <>
      <Button asChild variant="outline" className="max-sm:hidden">
        <Link href={href}>
          <PencilLineIcon data-icon="inline-start" aria-hidden />
          {label}
        </Link>
      </Button>
      <Button asChild variant="outline" size="sm" className="h-10 sm:hidden">
        <Link href={href}>
          <PencilLineIcon data-icon="inline-start" aria-hidden />
          {label}
        </Link>
      </Button>
    </>
  );
}

/**
 * The status marker and the way in as one action cluster in the card header. A finished
 * section offers Review; an unfinished one offers Fix, which lands on what is missing.
 */
function CardActions({
  complete,
  section,
  onEdit,
  fixHref,
}: {
  complete: boolean;
  section: string;
  onEdit: () => void;
  fixHref: string;
}) {
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <SectionState complete={complete} />
      {complete ? (
        <ReviewButton section={section} onClick={onEdit} />
      ) : (
        <FixButton section={section} href={fixHref} />
      )}
    </div>
  );
}

/* ───────────────────────────── Edit panel data ─────────────────────── */

/**
 * "Don't ask me again" for the Review question, kept per browser rather than per draft:
 * it is a preference about how this person works, not a fact about one complaint.
 */
const SKIP_REVIEW_PROMPT = "dristi:filing:skip-review-prompt";

function skipReviewPrompt(): boolean {
  try {
    return localStorage.getItem(SKIP_REVIEW_PROMPT) === "1";
  } catch {
    return false;
  }
}

function rememberSkipReviewPrompt(): void {
  try {
    localStorage.setItem(SKIP_REVIEW_PROMPT, "1");
  } catch {
    /* private mode — the question simply gets asked again next time */
  }
}

type PanelKey =
  | "complainant"
  | "advocate"
  | "accused"
  | "cheque"
  | "demand"
  | "jurisdiction"
  | "adr"
  | "witnesses"
  | "documents"
  | "affidavit";

/** A section of the filing, as this screen names it and navigates to it. */
type EditPanel = {
  title: string;
  step: StepId;
  /** What was actually entered — rows the person has not filled are left out. */
  fields: { label: string; value: string }[];
};

/** Drop the rows that would only say "Not provided" — an empty panel says that once. */
function entered(rows: { label: string; value: string }[]) {
  return rows.filter((r) => r.value.trim() && r.value !== NOT_PROVIDED);
}

/** The panel behind each card's Edit — what was entered, beside what it was read from. */
function buildPanels(draft: FilingDraft): Record<PanelKey, EditPanel> {
  const complainant = complainantSummary(draft.complainants[0]);
  const advocates = advocateSummaries(draft);
  const accused = accusedSummaries(draft);
  const cheques = chequeSummaries(draft);
  const notice = noticeSummary(draft.notices[0]);
  const jurisdiction = jurisdictionSummary(draft);
  const witnesses = witnessSummaries(draft);
  const documents = documentSummary(draft);
  const pss = draft.caseType === "pss25";
  const mandate = mandateSummary(draft);

  return {
    complainant: {
      title: "Complainant",
      step: "complainant",
      fields: entered([
        { label: "Name", value: complainant.name },
        { label: "Type", value: complainant.type },
        { label: "CIN or PAN", value: complainant.cinPan },
        { label: "Mobile", value: complainant.mobile },
        { label: "Email", value: complainant.email },
        { label: "Present address", value: complainant.presentAddress },
        { label: "Permanent address", value: complainant.permanentAddress },
        { label: "Power of attorney", value: complainant.poa },
      ]),
    },
    advocate: {
      title: "Advocates",
      step: "advocate",
      fields: entered(
        advocates.flatMap((a) => [
          { label: a.label, value: a.nameWithBar },
          { label: "Appearing for", value: a.appearingFor },
        ]),
      ),
    },
    accused: {
      title: "Accused",
      step: "accused",
      fields: entered(
        accused.flatMap((a) => [
          { label: a.label, value: joinDot(a.name, a.type) },
          { label: "Address", value: a.address },
        ]),
      ),
    },
    cheque: pss
      ? {
          title: "Mandate & failed debit",
          step: "cheque",
          fields: entered([
            { label: "Mandate", value: mandate.typeAndUmrn },
            { label: "Accused’s bank", value: mandate.accusedBank },
            ...debitSummaries(draft).flatMap((d) => [
              { label: d.label, value: joinDot(d.amount, d.presentedAndDishonoured) },
              { label: "Reason", value: d.returnReason },
            ]),
          ]),
        }
      : {
          title: "Cheque & return memo",
          step: "cheque",
          fields: entered(
            cheques.flatMap((c) => [
              { label: c.label, value: joinDot(c.amount, c.number) },
              { label: "Drawer’s bank", value: c.drawerBank },
              { label: "Returned", value: c.returned },
            ]),
          ),
        },
    demand: {
      title: "Demand notice & debt",
      step: "demand-notice",
      fields: entered([
        { label: "Nature of debt", value: notice.nature },
        { label: "Dispatched", value: notice.dispatched },
        { label: "Delivered", value: notice.delivered },
        { label: "Payment received", value: notice.payment },
        // Statutory, not entered: S-138 gives the drawer 15 days from the notice.
        { label: "Demand", value: "Pay within 15 days" },
      ]),
    },
    jurisdiction: {
      title: "Jurisdiction & limitation",
      step: "jurisdiction",
      fields: entered([
        pss
          ? { label: "Complainant’s bank", value: jurisdiction.bank }
          : { label: "Cheque presented by", value: jurisdiction.presentedBy },
        { label: "Bank", value: jurisdiction.bank },
        { label: "IFSC", value: jurisdiction.ifsc },
        { label: "Police station", value: jurisdiction.police },
        { label: "Cause of action", value: jurisdiction.causeDate },
        { label: "Complaint filing", value: jurisdiction.filingDate },
      ]),
    },
    adr: {
      title: "ADR, other details & prayer",
      step: "adr-prayer",
      fields: entered([
        { label: "Open to settlement (ADR)", value: adrLabel(draft) },
        { label: "Other details", value: otherDetailsText(draft) },
        { label: "Interim relief", value: interimReliefText(draft) },
        { label: "Final relief", value: finalReliefText(draft) },
      ]),
    },
    witnesses: {
      title: "Witnesses",
      step: "witnesses",
      fields: entered(
        witnesses.flatMap((w) => [
          { label: w.label, value: w.name },
          { label: "Will prove", value: w.prove },
        ]),
      ),
    },
    documents: {
      title: "Documents",
      step: "documents",
      fields: entered([
        {
          label: "Uploaded",
          value: documents.uploaded.length
            ? `${documents.uploaded.length} of ${documents.total} required documents attached`
            : "Nothing attached yet",
        },
        {
          label: "Pending",
          value: documents.remaining
            ? `${documents.remaining} required document${documents.remaining === 1 ? "" : "s"} still to upload`
            : "All required documents uploaded",
        },
      ]),
    },
    affidavit: {
      title: "Affidavit",
      step: "affidavit",
      fields: entered([{ label: "Affidavit", value: affidavitParagraphs(draft).join(" ") }]),
    },
  };
}

/**
 * The affidavit as it will be sworn: the filer's own text once they made it theirs,
 * otherwise the one composed from the case (`affidavit-section.tsx`).
 */
function affidavitParagraphs(draft: FilingDraft): string[] {
  return htmlToParagraphs(draft.affidavitProvided ? draft.affidavit : affidavitHtml(draft));
}

/* ───────────────────────────── Source files ────────────────────────── */

/* ───────────────────────────── Incomplete sections ─────────────────── */

/**
 * The count of what is left, beside Continue to sign. On this screen the cards are the
 * list, so the count does not open a second one: it takes the filer to the first
 * unfinished card and onto its Fix (owner, 2026-12-01).
 */
function IncompleteCount({
  count,
  firstCard,
  onShow,
}: {
  count: number;
  firstCard: string | null;
  /** Light up the unfinished cards for a moment. */
  onShow: () => void;
}) {
  const t = useTranslations();
  const go = () => {
    onShow();
    const card = firstCard ? document.getElementById(firstCard) : null;
    if (!card) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
    // The visible one: Fix has a phone and a desktop copy, one of them hidden.
    Array.from(card.querySelectorAll<HTMLElement>("a, button"))
      .find((el) => el.getClientRects().length > 0)
      ?.focus({ preventScroll: true });
  };
  return (
    <Button type="button" variant="ghost" className="text-muted-foreground" onClick={go}>
      <TriangleAlertIcon data-icon="inline-start" aria-hidden />
      {count === 1
        ? t("previewSection_oneSectionIncomplete")
        : t("previewSection_countSectionsIncomplete", { count: String(count) })}
    </Button>
  );
}

/**
 * Sandbox only: one press fills whatever the filing still needs, so a demo can go on to
 * signing. The flask is the product's mark for a sandbox shortcut (Sign has the same).
 */
function SandboxFillButton({ filling, onFill }: { filling: boolean; onFill: () => void }) {
  const t = useTranslations();
  const label = t("previewSection_sandboxFillWhatIsStillRequired");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          disabled={filling}
          onClick={onFill}
          className="text-muted-foreground"
        >
          {filling ? <Spinner aria-hidden /> : <FlaskConicalIcon aria-hidden />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/* ───────────────────────────── Screen ──────────────────────────────── */

export function PreviewSection() {
  const t = useTranslations();
  const courtText = useCourtText();
  const { draft, hrefFor, steps, update, latest } = useFiling();
  /** The sandbox fill is running (`SandboxFillButton`). */
  const [filling, setFilling] = React.useState(false);
  const fillForDemo = async () => {
    setFilling(true);
    try {
      const filled = await fillRequiredForSandbox(latest(), todayIso());
      update((d) => Object.assign(d, filled));
    } catch (error) {
      notify.error(t("previewSection_sandboxCouldntFill"));
      console.warn("[filing] sandbox fill failed", error);
    } finally {
      setFilling(false);
    }
  };
  const { prev, next } = neighbours("preview");
  const router = useRouter();
  const [view, setView] = React.useState("synopsis");
  /** The section Review was pressed on, while the question about leaving is open. */
  const [editKey, setEditKey] = React.useState<PanelKey | null>(null);
  /** Ticked in the question itself — remembered for this browser, not this draft. */
  const [dontAsk, setDontAsk] = React.useState(false);
  /** The backend completeness check runs on "Continue to sign". */
  const [validating, setValidating] = React.useState(false);
  /** The missing items the backend reported; `null` while the dialog is closed. */
  /** What is left, shown when Continue to sign (or the Complaint PDF) is refused. */
  const [finish, setFinish] = React.useState<{
    sections: SectionToFinish[];
    unplaced: string[];
  } | null>(null);
  /** The check itself could not run (offline, session ended, draft expired). */
  const [validateError, setValidateError] = React.useState<string | null>(null);
  /** Complete, and now being frozen for signing with its signing copy prepared. */
  const [preparing, setPreparing] = React.useState(false);

  const complainants = complainantSummaries(draft);
  const advocates = advocateSummaries(draft);
  const accused = accusedSummaries(draft);
  const cheques = chequeSummaries(draft);
  const pss = draft.caseType === "pss25";
  const mandate = mandateSummary(draft);
  const debits = debitSummaries(draft);
  const notices = noticeSummaries(draft);
  const jurisdiction = jurisdictionSummary(draft);
  // A witness with nothing entered is no witness (`witnessEntered`): not listed as empty rows.
  const witnesses = witnessSummaries(draft).filter((_, i) => witnessEntered(draft.witnesses[i]));
  /*
   * Each group of documents as a row, the way every other card reads: the group's name,
   * then one document per line. A required one not uploaded yet carries "Required".
   */
  const documentGroups = draft.documents
    .map((g) => ({
      id: g.id,
      label: g.title.replace(/: documents$/, ""),
      docs: g.docs.filter((d) => d.required || d.file),
    }))
    .filter((g) => g.docs.length > 0);

  const panels = React.useMemo(() => buildPanels(draft), [draft]);
  // A per-participant validate error names its case_participant_id; the saved ids say which
  // step it belongs to (`participants.<uuid>` → complainant / accused / witness).
  const participantStepById = React.useMemo(() => participantSteps(draft), [draft]);
  const panel = editKey ? panels[editKey] : null;

  /**
   * **Review is a way out of this screen, so it says so before it takes you.**
   *
   * It used to open a read-only peek beside the document — a third place a section's
   * values could be read, which could not be edited and therefore always ended in
   * "Open full section" anyway (owner, 2026-09-24). Now it asks once, and a person who
   * does not want to be asked again says so in the question itself.
   */
  const goTo = React.useCallback(
    (key: PanelKey) => router.push(hrefFor(panels[key].step)),
    [router, hrefFor, panels],
  );

  const fixHref = (key: PanelKey) => withMissing(hrefFor(panels[key].step));

  const review = (key: PanelKey) => {
    if (skipReviewPrompt()) {
      goTo(key);
      return;
    }
    setDontAsk(false);
    setEditKey(key);
  };

  const confirmReview = () => {
    const key = editKey;
    if (dontAsk) rememberSkipReviewPrompt();
    setEditKey(null);
    if (key) goTo(key);
  };

  // Completeness per section, from the same rule the sidebar counts with.
  const done = (key: PanelKey) => sectionComplete(draft, panels[key].step);
  const finishTitle = useFinishTitle();
  const [flash, setFlash] = React.useState(false);
  /** The uploaded file being looked at from the Documents card. */
  const [previewDoc, setPreviewDoc] = React.useState<{
    file: StoredFileRef;
    label: string;
  } | null>(null);
  const flashTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const showIncomplete = () => {
    setFlash(true);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(false), 2000);
  };
  React.useEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );
  const firstIncompleteCard = React.useMemo(() => {
    const step = incompleteSections(draft)[0];
    const key = (Object.keys(panels) as PanelKey[]).find((k) => panels[k].step === step);
    return key ? cardId(key) : null;
  }, [draft, panels]);
  const readyToSign = sectionComplete(draft, "preview");
  // Signing for a complainant means recording the oath in the same step, where the state
  // asks for one (`OTH-3`), so the way there says so. Advocates never take it.
  const { profile } = useProfile();
  const yourOathAhead = signatories(draft, profile).complainants.some(
    (s) => s.you && s.oathTaken === false,
  );

  /** The browser's print dialog — which is also how a PDF is saved. */
  const printFile = () => {
    if (typeof window !== "undefined") window.print();
  };

  const signAhead = steps.includes("sign");
  /*
   * A draft not on the backend has no server to ask, so its own sections decide, and Sign
   * stays locked as in the steps menu (issue #82). A backend case is asked on the press.
   */
  const signLocked = signAhead && signStepLocked(draft);
  const toFinish = (step: StepId, details?: string[]): SectionToFinish => ({
    key: step,
    title: courtText(getStep(step).title),
    href: withMissing(hrefFor(step)),
    details,
  });
  /** What this screen's own sections say is left. */
  const localFinish = () => ({
    sections: incompleteSections(draft).map((step) => toFinish(step)),
    unplaced: [],
  });
  /**
   * What the court's check refused, one row per section in the filing's order, its own
   * messages quietly under the section. A message no section claims is kept as a line.
   */
  const backendFinish = (errors: ValidationError[]) => {
    const bySection = new Map<StepId, string[]>();
    const unplaced: string[] = [];
    for (const e of errors) {
      const step = stepForValidationField(e.field, e.message, participantStepById);
      if (step) bySection.set(step, [...(bySection.get(step) ?? []), e.message]);
      else unplaced.push(e.message);
    }
    const order = (step: StepId) => WALK_ORDER.indexOf(step);
    return {
      sections: [...bySection.entries()]
        .sort(([x], [y]) => order(x) - order(y))
        .map(([step, details]) => toFinish(step, details)),
      unplaced,
    };
  };
  const continueHref = next ? hrefFor(next) : undefined;

  /**
   * "Continue to sign" asks the court's server whether the filing is complete before going
   * on to sign. If it is, the filer continues; if not, the missing items are listed and they
   * stay here — the backend is the authority on completeness (not the hints above). Bulk
   * filing (no sign step here) and local-only drafts just continue.
   */
  const continueToSign = async () => {
    if (signLocked) {
      setFinish(localFinish());
      return;
    }
    const caseId = draft.caseId;
    if (!signAhead || !caseId) {
      if (continueHref) router.push(continueHref);
      return;
    }
    setValidating(true);
    setValidateError(null);
    try {
      const { isValid, errors } = await getCaseFilingRepository().validateCase(caseId);
      if (!isValid) {
        setFinish(backendFinish(errors));
        return;
      }
      // Complete: freeze the case and prepare the copy everyone signs, before going on.
      setPreparing(true);
      await prepareCaseForSigning(caseId);
      if (continueHref) router.push(continueHref);
    } catch (err) {
      setValidateError(caseFilingErrorMessage(err));
    } finally {
      setValidating(false);
      setPreparing(false);
    }
  };

  return (
    <>
      <FilingMain>
        <FilingPageHeader
          title={t("previewSection_preview")}
          description={
            <>
              {t.rich("previewSection_checkEverythingYouHaveFiledUse", {
                strong: (chunks) => (
                  <strong className="font-semibold text-foreground">{chunks}</strong>
                ),
              })}
            </>
          }
        />

        <Tabs value={view} onValueChange={setView} className="gap-6">
          <div className="flex flex-col items-start justify-between gap-2 border-b border-hairline sm:flex-row sm:items-end">
            <TabsList
              variant="line"
              aria-label={t("previewSection_previewFormat")}
              className="order-2 sm:order-none"
            >
              <TabsTrigger value="synopsis" className="h-10 px-3">
                {t("previewSection_complaint")}
              </TabsTrigger>
              <TabsTrigger value="document" className="h-10 px-3">
                {t("previewSection_complaintPdf")}
              </TabsTrigger>
            </TabsList>
            <Button type="button" variant="outline" onClick={printFile} className="sm:mb-2">
              <PrinterIcon data-icon="inline-start" aria-hidden />
              {t("previewSection_printOrSaveAsPdf")}
            </Button>
          </div>

          {/* ── Synopsis ── */}
          <CardsFlash.Provider value={flash}>
            <TabsContent value="synopsis" className="flex flex-col gap-6">
              {/* No status badge here: the card captions below say it per section, and the
                footer says it once for the filing. */}
              <FormCard title={t("previewSection_filingSummary")}>
                <KeyValues
                  rows={[
                    { term: t("previewSection_offence"), value: CASE_TYPE.offence },
                    { term: t("previewSection_court"), value: courtText(COURT.name) },
                    {
                      term: t("previewSection_totalChequeAmount"),
                      value: totalChequeText(draft),
                    },
                    { term: t("previewSection_amountClaimed"), value: amountClaimedText(draft) },
                  ]}
                />
              </FormCard>

              <PreviewCard id={cardId("complainant")} incomplete={!done("complainant")}>
                <FormCard
                  title={t("previewSection_complainant")}
                  action={
                    <CardActions
                      complete={done("complainant")}
                      section="complainant"
                      onEdit={() => review("complainant")}
                      fixHref={fixHref("complainant")}
                    />
                  }
                >
                  {complainants.map((c) => (
                    <SubBlock
                      key={c.key}
                      title={c.label}
                      rows={[
                        { term: t("previewSection_name"), value: c.name },
                        { term: t("previewSection_type"), value: c.type },
                        ...(c.cinPan
                          ? [{ term: t("previewSection_cinOrPan"), value: c.cinPan }]
                          : []),
                        { term: t("previewSection_mobile"), value: c.mobile },
                        { term: t("previewSection_email"), value: c.email, optional: true },
                        { term: t("previewSection_presentAddress"), value: c.presentAddress },
                        {
                          term: t("previewSection_permanentAddress"),
                          value: c.permanentAddress,
                        },
                        { term: t("previewSection_powerOfAttorney"), value: c.poa },
                      ]}
                    />
                  ))}
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("advocate")} incomplete={!done("advocate")}>
                <FormCard
                  title={t("previewSection_advocates")}
                  action={
                    <CardActions
                      complete={done("advocate")}
                      section="advocates"
                      onEdit={() => review("advocate")}
                      fixHref={fixHref("advocate")}
                    />
                  }
                >
                  {advocates.length ? (
                    advocates.map((a) => (
                      <SubBlock
                        key={a.key}
                        title={a.label}
                        rows={[
                          { term: t("previewSection_name"), value: a.name },
                          { term: t("previewSection_barRegistration"), value: a.bar },
                          { term: t("previewSection_appearingFor"), value: a.appearingFor },
                        ]}
                      />
                    ))
                  ) : (
                    <p className="text-body-compact text-muted-foreground">
                      {t("previewSection_noAdvocateAddedTheComplainantAppears")}
                    </p>
                  )}
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("accused")} incomplete={!done("accused")}>
                <FormCard
                  title={t("previewSection_accused")}
                  action={
                    <CardActions
                      complete={done("accused")}
                      section="accused"
                      onEdit={() => review("accused")}
                      fixHref={fixHref("accused")}
                    />
                  }
                >
                  {accused.map((a) => (
                    <SubBlock
                      key={a.key}
                      title={a.label}
                      rows={[
                        { term: t("previewSection_name"), value: a.name },
                        { term: t("previewSection_type"), value: a.type },
                        { term: t("previewSection_address"), value: a.addressWithPolice },
                      ]}
                    />
                  ))}
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("cheque")} incomplete={!done("cheque")}>
                <FormCard
                  title={t("previewSection_chequeReturnMemo")}
                  action={
                    <CardActions
                      complete={done("cheque")}
                      section="cheque and return memo"
                      onEdit={() => review("cheque")}
                      fixHref={fixHref("cheque")}
                    />
                  }
                >
                  {cheques.map((c) => (
                    <SubBlock
                      key={c.key}
                      title={c.label}
                      rows={[
                        { term: t("previewSection_amount"), value: c.amount },
                        { term: t("previewSection_chequeNoDate"), value: c.numberAndDate },
                        { term: t("previewSection_drawersBank"), value: c.drawerBank },
                        { term: t("previewSection_drawersAccountNumber"), value: c.accountNumber },
                        { term: t("previewSection_returned"), value: c.returned },
                      ]}
                    />
                  ))}
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("demand")} incomplete={!done("demand")}>
                <FormCard
                  title={t("previewSection_demandNoticeDebt")}
                  action={
                    <CardActions
                      complete={done("demand")}
                      section="demand notice and debt"
                      onEdit={() => review("demand")}
                      fixHref={fixHref("demand")}
                    />
                  }
                >
                  {notices.map((n) => (
                    <SubBlock
                      key={n.key}
                      title={n.label}
                      rows={[
                        { term: t("previewSection_natureOfDebt"), value: n.nature },
                        { term: t("previewSection_noticeDispatched"), value: n.dispatched },
                        { term: t("previewSection_delivered"), value: n.delivered },
                        { term: t("previewSection_replyReceived"), value: n.replied },
                        { term: t("previewSection_paymentReceived"), value: n.payment },
                      ]}
                    />
                  ))}
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("jurisdiction")} incomplete={!done("jurisdiction")}>
                <FormCard
                  title={t("previewSection_jurisdictionLimitation")}
                  action={
                    <CardActions
                      complete={done("jurisdiction")}
                      section="jurisdiction and limitation"
                      onEdit={() => review("jurisdiction")}
                      fixHref={fixHref("jurisdiction")}
                    />
                  }
                >
                  <KeyValues
                    rows={[
                      {
                        term: t("previewSection_chequePresentedBy"),
                        value: jurisdiction.presentedBy,
                      },
                      { term: t("previewSection_policeStation"), value: jurisdiction.police },
                      { term: t("previewSection_causeOfAction"), value: jurisdiction.causeDate },
                      {
                        term: t("previewSection_complaintFilingDate"),
                        value: jurisdiction.filingDate,
                      },
                      {
                        term: t("previewSection_withinLimitation"),
                        value: jurisdiction.inTime ? (
                          <Badge variant="success">
                            <CheckIcon aria-hidden />
                            {t("previewSection_yesInTime")}
                          </Badge>
                        ) : (
                          <Badge variant="warning">
                            <TriangleAlertIcon aria-hidden />
                            {translateText(t, jurisdiction.delayText)}
                          </Badge>
                        ),
                      },
                    ]}
                  />
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("adr")} incomplete={!done("adr")}>
                <FormCard
                  title={t("previewSection_adrOtherDetailsPrayer")}
                  action={
                    <CardActions
                      complete={done("adr")}
                      section="ADR, other details and prayer"
                      onEdit={() => review("adr")}
                      fixHref={fixHref("adr")}
                    />
                  }
                >
                  <KeyValues
                    rows={[
                      { term: t("previewSection_openToSettlementAdr"), value: adrLabel(draft) },
                      {
                        term: t("previewSection_otherDetails"),
                        value: otherDetailsText(draft),
                        optional: true,
                      },
                      { term: t("previewSection_interimRelief"), value: interimReliefText(draft) },
                      { term: t("previewSection_finalRelief"), value: finalReliefText(draft) },
                    ]}
                  />
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("witnesses")} incomplete={!done("witnesses")}>
                <FormCard
                  title={t("previewSection_witnesses")}
                  action={
                    <CardActions
                      complete={done("witnesses")}
                      section="witnesses"
                      onEdit={() => review("witnesses")}
                      fixHref={fixHref("witnesses")}
                    />
                  }
                >
                  {witnesses.length === 0 ? (
                    <p className="text-body-compact text-muted-foreground">
                      {t("previewSection_noWitnessesAdded")}
                    </p>
                  ) : null}
                  {witnesses.map((w) => (
                    <SubBlock
                      key={w.key}
                      title={w.label}
                      rows={[
                        { term: w.term, value: w.name, optional: true },
                        { term: t("previewSection_willProve"), value: w.prove, optional: true },
                      ]}
                    />
                  ))}
                </FormCard>
              </PreviewCard>

              <PreviewCard id={cardId("documents")} incomplete={!done("documents")}>
                <FormCard
                  title={t("previewSection_documents")}
                  action={
                    <CardActions
                      complete={done("documents")}
                      section="documents"
                      onEdit={() => review("documents")}
                      fixHref={fixHref("documents")}
                    />
                  }
                >
                  {documentGroups.length ? (
                    <KeyValues
                      rows={documentGroups.map((g) => ({
                        term: g.label,
                        value: (
                          <span className="flex flex-col gap-3">
                            {g.docs.map((d) => (
                              /* The file itself, to check it is the right one (owner,
                               2026-12-02): its picture, which opens the same preview the
                               Documents step uses, here to look at only. */
                              <span key={d.id} className="flex items-center gap-3">
                                <ThumbnailWell>
                                  {d.file ? (
                                    <SlotThumbnail
                                      file={d.file}
                                      label={d.name}
                                      onPreview={() =>
                                        d.file && setPreviewDoc({ file: d.file, label: d.name })
                                      }
                                    />
                                  ) : null}
                                </ThumbnailWell>
                                <span className="flex min-w-0 flex-1 flex-col">
                                  <span
                                    className={cn(!d.file && "font-normal text-muted-foreground")}
                                  >
                                    {d.name}
                                  </span>
                                  {d.file ? (
                                    <span className="truncate text-caption font-normal text-muted-foreground">
                                      {d.file.name}
                                    </span>
                                  ) : null}
                                </span>
                                {d.file ? null : <RequiredTag />}
                              </span>
                            ))}
                          </span>
                        ),
                      }))}
                    />
                  ) : (
                    <p className="text-body-compact text-muted-foreground">
                      {t("previewSection_noDocumentsAddedYet")}
                    </p>
                  )}
                </FormCard>
              </PreviewCard>
              <PreviewCard id={cardId("affidavit")} incomplete={!done("affidavit")}>
                <FormCard
                  title={t("affidavitSection_affidavit")}
                  action={
                    <CardActions
                      complete={done("affidavit")}
                      section="affidavit"
                      onEdit={() => review("affidavit")}
                      fixHref={fixHref("affidavit")}
                    />
                  }
                >
                  <KeyValues
                    rows={[
                      {
                        term: t("affidavitSection_affidavit"),
                        // What kind of text it is; the text itself is in the Complaint PDF.
                        value: !draft.affidavitProvided
                          ? t("previewSection_affidavitStandardText")
                          : affidavitParagraphs(draft).length
                            ? t("previewSection_affidavitYourOwnText")
                            : NOT_PROVIDED,
                      },
                    ]}
                  />
                  {/* The text as it will be sworn, in full, as Relief shows its own: the filer
                    swears to the amounts and dates in it, so a summary of it is no check. */}
                  {affidavitParagraphs(draft).length ? (
                    <div className="flex max-w-[70ch] flex-col gap-3 text-body-compact text-foreground">
                      {affidavitParagraphs(draft).map((para, n) => (
                        <p key={n}>{para}</p>
                      ))}
                    </div>
                  ) : null}
                </FormCard>
              </PreviewCard>
            </TabsContent>
          </CardsFlash.Provider>

          {/* ── Court document ── */}
          <TabsContent value="document">
            {/* As on main. The backend renders the PDF from the saved case, complete or not
                (devs, 2026-12-02), so it is not gated on completeness here; a draft that
                never reached the backend (bulk filing signs elsewhere) keeps the sheet
                built in the browser. */}
            {signAhead && draft.caseId ? (
              <ComplaintPdf caseId={draft.caseId} validate={false} />
            ) : (
              <CourtDocument draft={draft} />
            )}
          </TabsContent>
        </Tabs>

        {validateError ? (
          <SectionNotice
            variant="destructive"
            title={t("previewSection_couldntCheckTheFilingWithThe")}
          >
            {validateError}
          </SectionNotice>
        ) : null}
      </FilingMain>

      {/* ── Review takes you to the section ── */}
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setEditKey(null);
        }}
      >
        <ChromeDialogContent
          mobileSheet
          className="sm:max-w-md"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>
              {t("previewSection_openTheValueSection", { value: panel?.title ?? "" })}
            </DialogTitle>
            <DialogDescription>{t("previewSection_changesAreMadeInTheSection")}</DialogDescription>
          </DialogHeader>

          <Field orientation="horizontal">
            <Checkbox
              id="skip-review-prompt"
              checked={dontAsk}
              onCheckedChange={(checked) => setDontAsk(checked === true)}
            />
            <FieldLabel htmlFor="skip-review-prompt" className="font-normal">
              {t("previewSection_dontAskMeAgain")}
            </FieldLabel>
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditKey(null)}>
              {t("previewSection_stayHere")}
            </Button>
            <Button type="button" onClick={confirmReview}>
              {t("previewSection_openSection")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      {/* ── An uploaded file, to look at; changing it happens in Documents ── */}
      <FilePreviewDialog
        file={previewDoc?.file ?? null}
        label={previewDoc?.label ?? ""}
        onClose={() => setPreviewDoc(null)}
      />

      {/* ── Continue to sign was refused: what is left, as the steps menu says it ── */}
      <Dialog
        open={!!finish}
        onOpenChange={(open) => {
          if (!open) setFinish(null);
        }}
      >
        <ChromeDialogContent pinned mobileSheet className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{finishTitle(finish?.sections.length ?? 0)}</DialogTitle>
          </DialogHeader>

          {/* Scrolls on its own when the list is long, so the header and footer stay put. */}
          <DialogBody className="flex flex-col gap-3">
            <SectionsToFinishList
              sections={finish?.sections ?? []}
              onNavigate={() => setFinish(null)}
            />
            <UnplacedDetails lines={finish?.unplaced ?? []} />
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFinish(null)}>
              {t("common_close")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        onContinue={continueToSign}
        continueDisabled={validating}
        // Dimmed while anything is left, for every draft; pressing it says what (the dialog).
        continueBlocked={signLocked}
        continueLabel={
          preparing
            ? t("previewSection_preparingTheDocument")
            : validating
              ? t("previewSection_checking")
              : // A host that signs elsewhere (bulk filing signs the batch at once) is gone back to.
                !steps.includes("sign")
                ? t("previewSection_backToAllCases")
                : yourOathAhead
                  ? t("previewSection_continueToSignAndOath")
                  : t("previewSection_continueToSign")
        }
        showSaveState={false}
        status={
          readyToSign ? (
            <span className="inline-flex items-center gap-2 text-body-compact text-success-ink">
              <CheckIcon className="size-4" aria-hidden />
              {t("previewSection_reviewed")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <IncompleteCount
                count={incompleteSections(draft).length}
                firstCard={firstIncompleteCard}
                onShow={showIncomplete}
              />
              {IS_SANDBOX ? <SandboxFillButton filling={filling} onFill={fillForDemo} /> : null}
            </span>
          )
        }
      />
    </>
  );
}
