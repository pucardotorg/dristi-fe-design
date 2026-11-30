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
  ChevronDownIcon,
  FlaskConicalIcon,
  LockIcon,
  ChevronRightIcon,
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
import { incompleteSections, sectionComplete, signatories } from "@/lib/filing/selectors";
import { signStepLocked } from "@/lib/filing/sign-readiness";
import { notify } from "@/components/feedback";
import { prepareCaseForSigning } from "@/lib/filing/case-esign";
import { getCaseFilingRepository } from "@/lib/filing/data";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { getStep, neighbours, type StepId } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import type { FilingDraft } from "@/lib/filing/types";
import { participantSteps, type ValidationError } from "@/lib/filing/validation";
import { MissingDetailsList } from "@/components/filing/missing-details-list";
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
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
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

type Row = { term: string; value: React.ReactNode };

function KeyValues({ rows }: { rows: Row[] }) {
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
          {/* An empty answer reads as absence, not as an answer: quiet, so the facts that
              were given and the "Incomplete" marks above stand out. */}
          <DescriptionDetails
            className={cn(
              "text-body-compact tabular-nums",
              r.value === NOT_PROVIDED
                ? "font-normal text-muted-foreground"
                : "font-medium text-foreground",
            )}
          >
            {r.value}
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
  | "documents";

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
  };
}

/* ───────────────────────────── Source files ────────────────────────── */

/* ───────────────────────────── Incomplete sections ─────────────────── */

/**
 * The count of what is left, which opens into the sections themselves. A count alone
 * says something is missing without saying where; each row here goes straight to that
 * section, without the Review question — naming the section is already the choice.
 */
function IncompleteSections({
  sections,
}: {
  sections: { key: string; title: string; href: string }[];
}) {
  const t = useTranslations();
  const count = sections.length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" className="text-muted-foreground">
          <TriangleAlertIcon data-icon="inline-start" aria-hidden />
          {count} section{count === 1 ? "" : "s"} incomplete
          <ChevronDownIcon data-icon="inline-end" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80 gap-2 p-2">
        <PopoverHeader className="px-2 pt-2">
          <PopoverTitle className="text-body-compact font-semibold">
            {t("previewSection_stillToComplete")}
          </PopoverTitle>
          <PopoverDescription className="text-caption">
            {t("previewSection_openASectionToFinishIt")}
          </PopoverDescription>
        </PopoverHeader>
        <ul className="flex flex-col">
          {sections.map((s) => (
            <li key={s.key}>
              <Button
                asChild
                variant="ghost"
                className="h-10 w-full justify-start gap-2 px-2 font-normal"
              >
                <Link href={s.href}>
                  <span className="min-w-0 flex-1 truncate text-left">{s.title}</span>
                  <ChevronRightIcon aria-hidden className="text-muted-foreground" />
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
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
  const [problems, setProblems] = React.useState<ValidationError[] | null>(null);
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
  const witnesses = witnessSummaries(draft);
  const documents = documentSummary(draft);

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
  const signLocked = signAhead && !draft.caseId && signStepLocked(draft);
  const continueHref = next ? hrefFor(next) : undefined;

  /**
   * "Continue to sign" asks the court's server whether the filing is complete before going
   * on to sign. If it is, the filer continues; if not, the missing items are listed and they
   * stay here — the backend is the authority on completeness (not the hints above). Bulk
   * filing (no sign step here) and local-only drafts just continue.
   */
  const continueToSign = async () => {
    if (signLocked) {
      notify.neutral(t("previewSection_finishEverySectionToSign"), { icon: LockIcon });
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
        setProblems(errors);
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
          <TabsContent value="synopsis" className="flex flex-col gap-6">
            {/* No status badge here: the card captions below say it per section, and the
                footer says it once for the filing. */}
            <FormCard title={t("previewSection_filingSummary")}>
              <KeyValues
                rows={[
                  {
                    term: t("previewSection_offence"),
                    value: pss ? t(PSS_CASE_TYPE.offence) : CASE_TYPE.offence,
                  },
                  { term: t("previewSection_court"), value: courtText(COURT.name) },
                  pss
                    ? {
                        term: t("previewSection_totalTransferAmount"),
                        value: totalTransferText(draft),
                      }
                    : {
                        term: t("previewSection_totalChequeAmount"),
                        value: totalChequeText(draft),
                      },
                  { term: t("previewSection_amountClaimed"), value: amountClaimedText(draft) },
                ]}
              />
            </FormCard>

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
                    ...(c.cinPan ? [{ term: t("previewSection_cinOrPan"), value: c.cinPan }] : []),
                    { term: t("previewSection_mobile"), value: c.mobile },
                    { term: t("previewSection_email"), value: c.email },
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
                  title={t("previewSection_mandate")}
                  rows={[
                    { term: t("previewSection_typeUmrn"), value: mandate.typeAndUmrn },
                    { term: t("previewSection_dateOfMandate"), value: mandate.date },
                    { term: t("previewSection_loanAgreementNumber"), value: mandate.loanNumber },
                    { term: t("previewSection_accusedsBank"), value: mandate.accusedBank },
                    { term: t("previewSection_mandateFiled"), value: mandate.filed },
                    ...(mandate.notFiledReason
                      ? [
                          {
                            term: t("previewSection_reasonNotFiled"),
                            value: mandate.notFiledReason,
                          },
                        ]
                      : []),
                  ]}
                />
                {debits.map((d) => (
                  <SubBlock
                    key={d.key}
                    title={d.label}
                    rows={[
                      { term: t("previewSection_amount"), value: d.amount },
                      {
                        term: t("previewSection_presentedDishonoured"),
                        value: d.presentedAndDishonoured,
                      },
                      { term: t("previewSection_bankInformed"), value: d.informedDate },
                      { term: t("previewSection_reason"), value: d.returnReason },
                    ]}
                  />
                ))}
              </FormCard>
            ) : (
              <FormCard
                title={t("previewSection_chequeReturnMemo")}
                action={
                  <CardActions
                    complete={done("cheque")}
                    section="cheque and return memo"
                    onEdit={() => review("cheque")}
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
            )}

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
                  pss
                    ? { term: t("previewSection_complainantsBank"), value: jurisdiction.bank }
                    : {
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
                  { term: t("previewSection_otherDetails"), value: otherDetailsText(draft) },
                  { term: t("previewSection_interimRelief"), value: interimReliefText(draft) },
                  { term: t("previewSection_finalRelief"), value: finalReliefText(draft) },
                ]}
              />
            </FormCard>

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
              {witnesses.map((w) => (
                <SubBlock
                  key={w.key}
                  title={w.label}
                  rows={[
                    { term: w.term, value: w.name },
                    { term: t("previewSection_willProve"), value: w.prove },
                  ]}
                />
              ))}
            </FormCard>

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
              contentClassName="gap-0"
            >
              {documents.lines.map((line, i) => (
                <p
                  key={i}
                  className="flex items-start gap-3 border-b border-hairline py-3 text-body-compact last:border-b-0"
                >
                  <span className="flex h-5 shrink-0 items-center">
                    <CheckIcon className="size-4 text-success-ink" aria-hidden />
                  </span>
                  {line}
                </p>
              ))}
              {documents.remaining ? (
                <p className="flex items-start gap-3 border-t border-hairline py-3 text-body-compact">
                  <span className="flex h-5 shrink-0 items-center">
                    <TriangleAlertIcon className="size-4 text-warning-ink" aria-hidden />
                  </span>
                  {documents.remaining} required document
                  {documents.remaining === 1 ? "" : "s"} still to upload
                </p>
              ) : null}
              {!documents.lines.length && !documents.remaining ? (
                <p className="py-3 text-body-compact text-muted-foreground">
                  {t("previewSection_noDocumentsAddedYet")}
                </p>
              ) : null}
            </FormCard>
          </TabsContent>

          {/* ── Court document ── */}
          <TabsContent value="document">
            {/* The backend renders the PDF from the saved case; a draft that never reached
                it (bulk filing signs elsewhere) keeps the sheet built in the browser. */}
            {signAhead && draft.caseId ? (
              <ComplaintPdf caseId={draft.caseId} onProblems={setProblems} />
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

      {/* ── Continue to sign was blocked: what the court still needs ── */}
      <Dialog
        open={!!problems}
        onOpenChange={(open) => {
          if (!open) setProblems(null);
        }}
      >
        <ChromeDialogContent pinned mobileSheet className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("previewSection_someDetailsAreStillNeeded")}</DialogTitle>
            <DialogDescription>{t("previewSection_theCourtNeedsTheseBeforeYou")}</DialogDescription>
          </DialogHeader>

          {/* Scrolls on its own when the list is long, so the header and footer stay put. */}
          <DialogBody>
            <MissingDetailsList
              problems={problems ?? []}
              participantSteps={participantStepById}
              onGo={(step) => {
                setProblems(null);
                router.push(withMissing(hrefFor(step)));
              }}
            />
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProblems(null)}>
              {t("common_close")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        onContinue={continueToSign}
        continueDisabled={validating}
        continueBlocked={signLocked}
        continueHint={signLocked ? t("previewSection_finishEverySectionToSign") : undefined}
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
              <IncompleteSections
                // The same list that locks Sign, so the count and the lock always agree.
                sections={incompleteSections(draft).map((step) => ({
                  key: step,
                  title: courtText(getStep(step).title),
                  // Opens the section with what is still empty marked (missing-fields.tsx).
                  href: withMissing(hrefFor(step)),
                }))}
              />
              {IS_SANDBOX ? <SandboxFillButton filling={filling} onFill={fillForDemo} /> : null}
            </span>
          )
        }
      />
    </>
  );
}
