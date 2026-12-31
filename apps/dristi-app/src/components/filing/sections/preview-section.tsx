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
import { CheckIcon, PencilLineIcon, TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { joinDot } from "@/lib/filing/format";
import { CASE_TYPE, COURT, PSS_CASE_TYPE } from "@/lib/filing/options";
import { useProfile } from "@/lib/filing/profile";
import { sectionComplete, signatories, witnessEntered } from "@/lib/filing/selectors";
import { signStepLocked } from "@/lib/filing/sign-readiness";
import { readyForSigning } from "@/lib/filing/case-esign";
import { caseFilingErrorMessage } from "@/lib/filing/data/cases-api";
import { useComplaintPdfDownload } from "@/lib/filing/use-complaint-pdf-download";
import { notify } from "@/components/feedback";
import { DownloadPdfButton } from "@/components/filing/download-pdf-button";
import { getStep, neighbours, WALK_ORDER, type StepId } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { useFilingSettings } from "@/lib/filing/use-filing-settings";
import type { FilingDraft, StoredFileRef } from "@/lib/filing/types";
import { FilePreviewDialog } from "@/components/filing/upload/file-preview-dialog";
import { SlotThumbnail, ThumbnailWell } from "@/components/filing/upload/thumbnail";
import {
  participantSteps,
  stepForValidationField,
  type ValidationError,
} from "@/lib/filing/validation";
import { type SectionToFinish } from "@/components/filing/sections-to-finish";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionRow,
  DescriptionTerm,
} from "@/components/ui/description-list";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { ChromeDialogContent } from "@/components/chrome/app-chrome";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CountPill } from "@/components/filing/count-pill";
import { FilingFooter } from "@/components/filing/filing-footer";
import { SignGateDialog, useSignGateSections } from "@/components/filing/sign-gate";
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

/**
 * A section card on Preview: its anchor, and whether it is incomplete, which its rows
 * read. The scroll margin clears the sticky top bar (and the Sections bar on a phone)
 * with a gutter to spare.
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
  return (
    <div id={id} className="scroll-mt-36 sm:scroll-mt-20">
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

/* ───────────────────────────── Screen ──────────────────────────────── */

export function PreviewSection() {
  const t = useTranslations();
  const courtText = useCourtText();
  const { nativelyDigital } = useFilingSettings();
  const { draft, hrefFor, steps } = useFiling();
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
  /** The uploaded file being looked at from the Documents card. */
  const [previewDoc, setPreviewDoc] = React.useState<{
    file: StoredFileRef;
    label: string;
  } | null>(null);
  const readyToSign = sectionComplete(draft, "preview");
  // Signing for a complainant means recording the oath in the same step, where the state
  // asks for one (`OTH-3`), so the way there says so. Advocates never take it.
  const { profile } = useProfile();
  const yourOathAhead = signatories(draft, profile).complainants.some(
    (s) => s.you && s.oathTaken === false,
  );

  const signAhead = steps.includes("sign");
  /*
   * A draft not on the backend has no server to ask, so what is left here decides, and Sign
   * stays locked as in the steps menu (issue #82). A backend case is asked on the press,
   * and the backend's answer decides: what this device finds left is only a hint for it.
   */
  const onBackend = signAhead && !!draft.caseId;
  const signLocked = signAhead && signStepLocked(draft, profile);
  /*
   * What holds signing back (owner, 2026-12-03): sections with fields still empty, the
   * documents not in place, and FIL-06. Preview is never blocked by it and carries no list
   * of it (its cards mark what is empty); Continue to sign and the floating count open it
   * as one dialog.
   */
  const gateSections = useSignGateSections();
  const left = signAhead ? gateSections : [];
  const openGate = () => setFinish({ sections: left, unplaced: [] });
  const signWaits = signLocked || (signAhead && !onBackend && left.length > 0);
  const toFinish = (step: StepId, details?: string[]): SectionToFinish => ({
    key: step,
    title: courtText(getStep(step).title),
    href: withMissing(hrefFor(step)),
    details,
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
  /*
   * The backend's own PDF, saved as a file: printing the page would bring the screen around
   * it. Only a draft saved to the backend has one (the same drafts that show it below).
   */
  const pdf = useComplaintPdfDownload(signAhead ? draft.caseId : undefined, (error) =>
    notify.error(t("previewSection_couldntDownloadThePdf"), {
      description: caseFilingErrorMessage(error),
    }),
  );
  const continueHref = next ? hrefFor(next) : undefined;

  /**
   * "Continue to sign" asks the court's server whether the filing is complete before going
   * on to sign, whatever this device finds left. If it is, the filer continues; if not, the
   * missing items are listed and they stay here — the backend is the authority on
   * completeness (not the hints above). The
   * case stays a draft: it is locked on Sign, once a way to sign is chosen. Bulk filing (no
   * sign step here) and local-only drafts just continue.
   */
  const continueToSign = async () => {
    // While anything is left, the button says what, in the dialog.
    if (signWaits) {
      openGate();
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
      const ready = await readyForSigning(caseId);
      if (ready.kind === "incomplete") {
        setFinish(backendFinish(ready.problems));
        return;
      }
      if (continueHref) router.push(continueHref);
    } catch (err) {
      setValidateError(caseFilingErrorMessage(err));
    } finally {
      setValidating(false);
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
            {pdf.download ? (
              <DownloadPdfButton
                onDownload={pdf.download}
                downloading={pdf.downloading}
                className="sm:mb-2"
              >
                {t("previewSection_downloadPdf")}
              </DownloadPdfButton>
            ) : null}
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
              {pss ? (
                /* A PSS Act draft: the mandate once, then each failed debit (brief §8). */
                <FormCard
                  title={t("previewSection_mandateFailedDebit")}
                  action={
                    <CardActions
                      complete={done("cheque")}
                      section="mandate and failed debit"
                      onEdit={() => review("cheque")}
                      fixHref={fixHref("cheque")}
                    />
                  }
                >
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
              )}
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
                {/* The text as it will be sworn, in full, in a row like Interim and Final
                    relief: the filer swears to the amounts and dates in it, so a summary of
                    it is no check. */}
                <KeyValues
                  rows={[
                    {
                      term: t("affidavitSection_affidavit"),
                      value: affidavitParagraphs(draft).length ? (
                        <span className="flex flex-col gap-3">
                          {affidavitParagraphs(draft).map((para, n) => (
                            <span key={n}>{para}</span>
                          ))}
                        </span>
                      ) : (
                        NOT_PROVIDED
                      ),
                    },
                  ]}
                />
              </FormCard>
            </PreviewCard>
          </TabsContent>

          {/* ── Court document ── */}
          <TabsContent value="document">
            {/* Never gated: the backend renders the PDF from the saved case, complete or
                not, and blanks print as they are (owner, 2026-12-03). A draft that never
                reached the backend (bulk filing signs elsewhere) keeps the sheet built in
                the browser. */}
            {signAhead && draft.caseId ? (
              <ComplaintPdf caseId={draft.caseId} />
            ) : (
              <CourtDocument draft={draft} nativelyDigital={nativelyDigital} />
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
      <SignGateDialog
        open={!!finish}
        onOpenChange={(open) => {
          if (!open) setFinish(null);
        }}
        sections={finish?.sections ?? []}
        unplaced={finish?.unplaced ?? []}
      />

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        onContinue={continueToSign}
        continueDisabled={validating}
        continueLabel={
          validating
            ? t("previewSection_checking")
            : // A host that signs elsewhere (bulk filing signs the batch at once) is gone back to.
              !steps.includes("sign")
              ? t("previewSection_backToAllCases")
              : yourOathAhead
                ? t("previewSection_continueToSignAndOath")
                : t("previewSection_continueToSign")
        }
        showSaveState={false}
        pill={
          signWaits && left.length > 0 ? (
            <CountPill onClick={openGate}>
              {left.length === 1
                ? t("signGate_oneSectionLeft")
                : t("signGate_countSectionsLeft", { count: String(left.length) })}
            </CountPill>
          ) : undefined
        }
        status={
          signWaits ? null : readyToSign ? (
            <span className="inline-flex items-center gap-2 text-body-compact text-success-ink">
              <CheckIcon className="size-4" aria-hidden />
              {t("previewSection_reviewed")}
            </span>
          ) : null
        }
      />
    </>
  );
}
