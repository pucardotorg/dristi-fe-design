"use client";

/**
 * Demand notice & debt — the statutory notice and the debt the cheque (or, on a PSS Act
 * draft, the electronic transfer) was meant to clear.
 *
 * The uploaded notice, postal receipt and AD card can be opened beside the form. Service
 * branches on whether the notice was delivered.
 */

import * as React from "react";

import { blankNotice } from "@/lib/filing/blank";
import { useDropDowns } from "@/lib/filing/use-drop-downs";
import {
  natureDebtOtherNeeded,
  noticeComplete,
  noticeDispatchIssue,
  noticeDispatchLate,
  noticeServiceIssue,
} from "@/lib/filing/selectors";
import { toLongDate } from "@/lib/filing/format";
import {
  pssDispatchIssue,
  pssDispatchLate,
  pssNoticeDeadline,
  pssServiceInFuture,
} from "@/lib/filing/mandate";
import { neighbours } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { useSaveOnChoice } from "@/lib/filing/use-autosave";
import { useContinue } from "@/lib/filing/use-continue";
import { useDemandNoticeEvidence } from "@/lib/filing/use-demand-notice-evidence";
import { useRemoveCaseRecord } from "@/lib/filing/use-remove-case-record";
import type { DemandNotice, NoticeField } from "@/lib/filing/types";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { DateField } from "@/components/filing/date-field";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { FormCard, FormDivider, FormRow, HalfWidth } from "@/components/filing/form-card";
import { FormField } from "@/components/filing/form-field";
import { CorrectionInstance, useCorrectionInstanceRequest } from "@/components/filing/posture";
import { OptionSelect, PrefixInput, TextField } from "@/components/filing/inputs";
import { SectionNotice } from "@/components/filing/notices";
import { SectionTabs } from "@/components/filing/section-tabs";
import { YesNoSegmented } from "@/components/filing/segmented";
import { useSectionDocuments } from "@/components/filing/documents/use-section-documents";
import {
  SourcePanel,
  ViewSourceButton,
  useSourceOpenState,
} from "@/components/filing/source-panel";
import { todayIso } from "@/lib/filing/format";
import { useTranslations } from "next-intl";

/**
 * The words that name the instrument. A PSS Act notice is about a failed electronic
 * transfer, not a cheque (brief §5); the fields and their order are the same.
 */
const S138_COPY = {
  subtitle: "demandNoticeSection_detailsOfTheStatutoryDemandNotice",
  debtCard: "demandNoticeSection_theDebtOrLiabilityTheCheque",
  debtTip: "demandNoticeSection_theLegallyEnforceableDebtOrLiability",
  debtOtherHelp: "demandNoticeSection_whatTheChequeWasGivenTo",
  debtOtherPlaceholder: "demandNoticeSection_eGUnpaidRentForThe",
  noticeCard: "demandNoticeSection_theStatutoryNoticeDemandingPaymentSent",
  dispatchTip: "demandNoticeSection_theNoticeMustBeSentWithin",
  lateWarning: "demandNoticeSection_demandNoticeNotIssuedWithin30",
  paymentCard: "demandNoticeSection_paymentAgainstTheCheque",
  paymentCardDescription: "demandNoticeSection_whetherTheAccusedHasPaidAny",
  paymentQuestion: "demandNoticeSection_hasTheDrawerAccusedMadeFull",
  partAmountHelp: "demandNoticeSection_deductedFromTheChequeAmountTo",
  trackingTip: "demandNoticeSection_consignmentTrackingNumberFromThePostal",
} as const;

const PSS_COPY = {
  subtitle: "demandNoticeSection_detailsOfTheStatutoryNoticeTransfer",
  debtCard: "demandNoticeSection_theDebtOrLiabilityTheTransfer",
  debtTip: "demandNoticeSection_thePurposeOrUnderlyingTransaction",
  debtOtherHelp: "demandNoticeSection_whatTheTransferWasMeantTo",
  debtOtherPlaceholder: "demandNoticeSection_eGOverdueInstalmentsOnA",
  noticeCard: "demandNoticeSection_theStatutoryNoticeSentAfterDebit",
  dispatchTip: "demandNoticeSection_theNoticeMustBeSentWithinBank",
  lateWarning: "demandNoticeSection_demandNoticeNotIssuedWithin30Bank",
  paymentCard: "demandNoticeSection_paymentAgainstTheTransfer",
  paymentCardDescription: "demandNoticeSection_whetherTheAccusedHasPaidTransfer",
  paymentQuestion: "demandNoticeSection_hasTheAccusedMadeFullOr",
  partAmountHelp: "demandNoticeSection_deductedFromTheTransferAmount",
  trackingTip: "demandNoticeSection_usedToTrackDelivery",
} as const satisfies Record<keyof typeof S138_COPY, string>;
/** Tab ids are notice ids; `null` when a stale id arrives after a removal. */
function indexOfId(notices: { id: string }[], id: string): number | null {
  const i = notices.findIndex((n) => n.id === id);
  return i >= 0 ? i : null;
}

export function DemandNoticeSection() {
  const t = useTranslations();
  const dropDowns = useDropDowns();
  const { draft, update, hrefFor } = useFiling();
  const removeRecord = useRemoveCaseRecord();
  const { prev, next } = neighbours("demand-notice");
  const { save, error, autosaveProps } = useDemandNoticeEvidence();
  const notices = draft.notices;

  const [active, setActive] = React.useState(0);
  // Kept apart from `removeOpen` so the dialog keeps its wording while it fades out.
  const [removeIndex, setRemoveIndex] = React.useState(0);
  const [removeOpen, setRemoveOpen] = React.useState(false);
  /**
   * The source rail is a column beside the form from `xl` up, so it starts expanded
   * there; below that it is a sheet over the form, opened by "View source document".
   */
  const [sourceOpen, setSourceOpen] = useSourceOpenState();

  const index = Math.min(active, notices.length - 1);
  const notice = notices[index];

  const pss = draft.caseType === "pss25";
  const copy = pss ? PSS_COPY : S138_COPY;

  /** `LDN-2`: a PSS Act notice is checked against the failed debits, a Section 138 one against the cheques. */
  const dispatchError = (() => {
    if (!pss) return noticeDispatchIssue(draft, index);
    const issue = pssDispatchIssue(draft, index);
    if (!issue) return undefined;
    if (issue.kind === "future") return t("demandNoticeSection_cannotBeAfterToday");
    const date = toLongDate(issue.firstDishonour);
    return issue.severalDebits
      ? t("demandNoticeSection_cannotBeBeforeEveryDebitWas", { date })
      : t("demandNoticeSection_cannotBeBeforeTheDebitWas", { date });
  })();
  const dispatchLate = pss ? pssDispatchLate(draft, index) : noticeDispatchLate(draft, index);
  /** `LDN-6` / `LDN-7`: on a PSS Act draft the delivery or return date also cannot be after today. */
  const serviceError =
    pss && pssServiceInFuture(notice)
      ? t("demandNoticeSection_cannotBeAfterToday")
      : noticeServiceIssue(notice);
  /** The PSS Act deadline under the field, once a debit says when the bank told the complainant. */
  const deadline = pss ? pssNoticeDeadline(draft, index) : undefined;
  const dispatchHelp =
    deadline && !dispatchError
      ? t("demandNoticeSection_dueWithin30DaysOfThe", { date: toLongDate(deadline) })
      : undefined;

  /* A scrutiny defect on "Demand notice 1 › Tracking number" selects that tab first. */
  useCorrectionInstanceRequest("demand-notice", setActive);

  // This notice's papers and the proof of debt, beside its form: the same slots the
  // Documents step shows. The reply's slot arrives once the accused replied (`DCM-6`).
  const documents = useSectionDocuments("demand-notice", index);

  const set = <K extends keyof DemandNotice>(key: K, value: DemandNotice[K]) =>
    update((d) => {
      d.notices[index][key] = value;
    });

  const editField = (key: NoticeField, value: string) =>
    update((d) => {
      d.notices[index][key] = value;
    });

  // Dropdowns, yes/no and dates save as they are chosen (`useSaveOnChoice`).
  const saveChoice = useSaveOnChoice(save, draft);
  const choose = <K extends keyof DemandNotice>(key: K, value: DemandNotice[K]) => {
    set(key, value);
    saveChoice();
  };
  const chooseField = (key: NoticeField, value: string) => {
    editField(key, value);
    saveChoice();
  };

  const addNotice = () => {
    update((d) => {
      d.notices.push(blankNotice());
    });
    setActive(notices.length);
  };

  const askRemove = (id: string) => {
    const i = indexOfId(notices, id);
    if (i === null || notices.length <= 1) return;
    setRemoveIndex(i);
    setRemoveOpen(true);
  };

  const confirmRemove = () => {
    const i = removeIndex;
    setRemoveOpen(false);
    // Its upload group goes with it, so the list of documents stops asking for it — and
    // its files leave this browser and the case.
    if (!removeRecord("notice", i)) return;
    const remaining = notices.length - 1;
    let a = index;
    if (i < a) a -= 1;
    if (a >= remaining) a = remaining - 1;
    setActive(Math.max(0, a));
  };

  /* Save every complete demand notice to the case, then move on. A save failure keeps the
     filer here with the reason, so the data loss is visible. */
  const continueHref = next ? hrefFor(next) : undefined;
  const { continuing, onContinue } = useContinue(save, continueHref);

  return (
    <>
      <FilingMain sourceOpen={sourceOpen} {...autosaveProps}>
        <FilingPageHeader
          title={t("demandNoticeSection_demandNoticeDebt")}
          description={t(copy.subtitle)}
        />

        <SectionTabs
          tabs={notices.map((n, i) => ({
            id: n.id,
            label: `Demand notice ${i + 1}`,
            status: noticeComplete(n) ? "complete" : "attention",
            removable: notices.length > 1,
          }))}
          activeId={notice.id}
          onSelect={(id) => setActive(indexOfId(notices, id) ?? index)}
          onRemove={askRemove}
          addLabel={t("demandNoticeSection_addDemandNotice")}
          onAdd={addNotice}
          trailing={!sourceOpen ? <ViewSourceButton onClick={() => setSourceOpen(true)} /> : null}
        />

        <CorrectionInstance value={index}>
          {/* A PSS Act notice is not tied to one debit, so "a notice per cheque" has no match. */}
          {pss ? null : (
            <SectionNotice variant="neutral">
              {t("demandNoticeSection_whereSeveralNoticesWentOutFor")}
            </SectionNotice>
          )}

          {/* What the cheque or transfer was meant to discharge */}
          <FormCard title={t("demandNoticeSection_natureOfDebt")} description={t(copy.debtCard)}>
            <FormRow>
              <FormField
                label={t("demandNoticeSection_natureOfDebtOrOtherLiability")}
                name="natureDebt"
                required
                tip={t(copy.debtTip)}
              >
                <OptionSelect
                  value={notice.natureDebt}
                  onValueChange={(v) => chooseField("natureDebt", v)}
                  options={dropDowns.natureOfDebt}
                  ariaLabel={t("demandNoticeSection_natureOfDebtOrOtherLiability")}
                />
              </FormField>
            </FormRow>
            {natureDebtOtherNeeded(notice) ? (
              <FormField
                label={t("demandNoticeSection_describeTheDebtOrLiability")}
                name="natureDebtOther"
                required
                help={t(copy.debtOtherHelp)}
              >
                <TextField
                  value={notice.natureDebtOther}
                  onChange={(v) => editField("natureDebtOther", v)}
                  placeholder={t(copy.debtOtherPlaceholder)}
                />
              </FormField>
            ) : null}
          </FormCard>

          {/* The notice itself, and how it was served */}
          <FormCard
            title={t("demandNoticeSection_legalDemandNotice")}
            description={t(copy.noticeCard)}
          >
            <FormRow>
              <FormField
                label={t("demandNoticeSection_dateOfDispatchOfDemandNotice")}
                name="dispatchDate"
                required
                error={dispatchError}
                help={dispatchHelp}
                tip={t(copy.dispatchTip)}
              >
                <DateField
                  maxDate={todayIso()}
                  value={notice.dispatchDate}
                  onChange={(v) => chooseField("dispatchDate", v)}
                  ariaLabel={t("demandNoticeSection_dateOfDispatchOfDemandNotice")}
                />
              </FormField>
              <FormField label={t("demandNoticeSection_modeOfService")} name="modeService" required>
                <OptionSelect
                  value={notice.modeService}
                  onValueChange={(v) => chooseField("modeService", v)}
                  options={dropDowns.modeOfService}
                  ariaLabel={t("demandNoticeSection_modeOfService")}
                />
              </FormField>
            </FormRow>

            {dispatchLate ? (
              <SectionNotice variant="warning">{t(copy.lateWarning)}</SectionNotice>
            ) : null}

            <HalfWidth>
              <FormField
                label={t("demandNoticeSection_trackingNumber")}
                name="tracking"
                optional
                tip={t(copy.trackingTip)}
              >
                <TextField
                  value={notice.tracking}
                  onChange={(v) => editField("tracking", v)}
                  placeholder={t("demandNoticeSection_enterTrackingNumber")}
                  autoComplete="off"
                />
              </FormField>
            </HalfWidth>

            <FormDivider />

            <FormField
              asGroup
              label={t("demandNoticeSection_whetherDelivered")}
              name="delivered"
              required
            >
              <YesNoSegmented
                value={notice.delivered}
                onValueChange={(v) => choose("delivered", v)}
                ariaLabel={t("demandNoticeSection_whetherTheDemandNoticeWasDelivered")}
              />
            </FormField>

            {notice.delivered === "yes" ? (
              <>
                <FormRow>
                  <FormField
                    name="deliveryDate"
                    label={t("demandNoticeSection_dateOfDelivery")}
                    required
                    error={serviceError}
                    help={t("demandNoticeSection_the15DayPaymentWindowRuns")}
                  >
                    <DateField
                      maxDate={todayIso()}
                      value={notice.deliveryDate}
                      onChange={(v) => chooseField("deliveryDate", v)}
                      ariaLabel={t("demandNoticeSection_dateOfDelivery")}
                    />
                  </FormField>
                </FormRow>
                <FormField
                  asGroup
                  name="replied"
                  label={t("demandNoticeSection_hasTheAccusedRepliedToThe")}
                >
                  <YesNoSegmented
                    value={notice.replied}
                    onValueChange={(v) => choose("replied", v)}
                    ariaLabel={t("demandNoticeSection_hasTheAccusedRepliedToThe")}
                  />
                </FormField>
              </>
            ) : (
              <>
                <FormRow>
                  <FormField
                    name="returnDate"
                    label={t("demandNoticeSection_dateOfReturnAsNotDelivered")}
                    required
                    error={serviceError}
                    tip={pss ? t("demandNoticeSection_dateOnWhichTheDemandNotice") : undefined}
                  >
                    <DateField
                      maxDate={todayIso()}
                      value={notice.returnDate}
                      onChange={(v) => choose("returnDate", v)}
                      ariaLabel={t("demandNoticeSection_dateOfReturnAsNotDelivered")}
                    />
                  </FormField>
                  <FormField
                    label={t("demandNoticeSection_reasonForNonDelivery")}
                    name="nonDeliveryReason"
                    required
                  >
                    <OptionSelect
                      value={notice.nonDeliveryReason}
                      onValueChange={(v) => choose("nonDeliveryReason", v)}
                      options={dropDowns.nonDeliveryReason}
                      ariaLabel={t("demandNoticeSection_reasonForNonDelivery")}
                    />
                  </FormField>
                </FormRow>
                <SectionNotice variant="info">
                  {t("demandNoticeSection_aNoticeReturnedUnservedCanStill")}
                </SectionNotice>
              </>
            )}
          </FormCard>

          {/* Anything already paid comes off the claim */}
          <FormCard title={t(copy.paymentCard)} description={t(copy.paymentCardDescription)}>
            <HalfWidth>
              <FormField
                name="paymentStatus"
                label={t(copy.paymentQuestion)}
                required
                tip={t("demandNoticeSection_ifAnyAmountHasAlreadyBeen")}
              >
                <OptionSelect
                  value={notice.paymentStatus}
                  onValueChange={(v) => choose("paymentStatus", v as DemandNotice["paymentStatus"])}
                  options={dropDowns.paymentStatus}
                  ariaLabel={t(copy.paymentQuestion)}
                />
              </FormField>
            </HalfWidth>

            {notice.paymentStatus === "part" ? (
              <HalfWidth>
                <FormField
                  name="partAmount"
                  label={t("demandNoticeSection_howMuchPaymentHasAlreadyBeen")}
                  required
                  help={t(copy.partAmountHelp)}
                >
                  <PrefixInput
                    prefix="₹"
                    value={notice.partAmount}
                    onChange={(v) => set("partAmount", v)}
                    placeholder={t("demandNoticeSection_amountPaidSoFar")}
                    inputMode="numeric"
                  />
                </FormField>
              </HalfWidth>
            ) : null}
          </FormCard>
        </CorrectionInstance>

        {error ? (
          <SectionNotice
            variant="destructive"
            title={t("demandNoticeSection_couldntSaveToTheCourtsServer")}
          >
            {error}
          </SectionNotice>
        ) : null}
      </FilingMain>

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        onContinue={continueHref ? onContinue : undefined}
        continueDisabled={continuing}
        continueLabel={
          continuing ? t("demandNoticeSection_saving") : t("demandNoticeSection_continue")
        }
      />

      <ConfirmDialog
        note={t("demandNoticeSection_thisCannotBeUndone")}
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={t("demandNoticeSection_removeDemandNoticeValue", { value: String(removeIndex + 1) })}
        description={t("demandNoticeSection_areYouSureYouWantTo")}
        confirmLabel={t("demandNoticeSection_yesRemove")}
        onConfirm={confirmRemove}
      />

      {documents.slots.input}
      {documents.slots.live}
      <SourcePanel {...documents} open={sourceOpen} onOpenChange={setSourceOpen} />
    </>
  );
}
