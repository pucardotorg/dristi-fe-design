"use client";

/**
 * Mandate & failed debit — the PSS Act's version of the cheque step (brief §4).
 *
 * The mandate and the accused's bank are asked once, in a card above the tabs; only the
 * failed debits repeat, one tab each, the way cheques do on a Section 138 filing.
 */

import * as React from "react";

import { blankDebit } from "@/lib/filing/blank";
import type { IfscResult } from "@/lib/filing/lookups";
import {
  debitComplete,
  debitIssues,
  debitReasonNeedsCheck,
  mandateDateIssue,
  type DebitIssue,
} from "@/lib/filing/mandate";
import { DEBIT_RETURN_REASONS, MANDATE_TYPES } from "@/lib/filing/options";
import { neighbours } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { useRemoveCaseRecord } from "@/lib/filing/use-remove-case-record";
import type { FailedDebitField, MandateField } from "@/lib/filing/types";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { DateField } from "@/components/filing/date-field";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { FormCard, FormRow, FormSubhead, HalfWidth } from "@/components/filing/form-card";
import { FormField } from "@/components/filing/form-field";
import { IfscField } from "@/components/filing/ifsc-field";
import { OptionSelect, PrefixInput, TextField } from "@/components/filing/inputs";
import { SectionNotice } from "@/components/filing/notices";
import { SectionTabs } from "@/components/filing/section-tabs";
import { YesNoSegmented } from "@/components/filing/segmented";
import { useTranslations } from "next-intl";

const ISSUE_KEYS = {
  notPositive: "mandateSection_enterAnAmountAboveZero",
  future: "mandateSection_cannotBeAfterToday",
  beforeMandate: "mandateSection_cannotBeBeforeTheDateOfMandate",
  beforePresented: "mandateSection_cannotBeBeforeTheDatePresented",
  beforeDishonour: "mandateSection_cannotBeBeforeTheDateOfDishonour",
} as const satisfies Record<DebitIssue, string>;

export function MandateSection() {
  const t = useTranslations();
  const { draft, update, hrefFor } = useFiling();
  const { prev, next } = neighbours("cheque");
  const { mandate, debits } = draft;
  const removeRecord = useRemoveCaseRecord();

  const [active, setActive] = React.useState(0);
  // Kept apart from `removeOpen` so the dialog keeps its wording while it fades out.
  const [removeIndex, setRemoveIndex] = React.useState(0);
  const [removeOpen, setRemoveOpen] = React.useState(false);

  const index = Math.min(active, debits.length - 1);
  const debit = debits[index];
  const issues = debitIssues(debit, mandate);
  const issueText = (issue: DebitIssue | undefined) => (issue ? t(ISSUE_KEYS[issue]) : undefined);

  const editMandate = (key: MandateField, value: string) =>
    update((d) => {
      d.mandate[key] = value;
    });

  const editDebit = (key: FailedDebitField, value: string) =>
    update((d) => {
      d.debits[index][key] = value;
    });

  /** Retyping the code invalidates whatever the last lookup filled from it. */
  const editIfsc = (value: string) =>
    update((d) => {
      d.mandate.ifsc = value;
      d.mandate.ifscFetched = false;
    });

  const fillFromIfsc = (hit: IfscResult) =>
    update((d) => {
      d.mandate.ifsc = hit.ifsc;
      d.mandate.bankName = hit.bank;
      d.mandate.bankBranch = hit.branch;
      d.mandate.ifscFetched = true;
    });

  const addDebit = () => {
    update((d) => {
      d.debits.push(blankDebit());
    });
    setActive(debits.length);
  };

  const askRemove = (id: string) => {
    const i = debits.findIndex((d) => d.id === id);
    if (i < 0 || debits.length <= 1) return;
    setRemoveIndex(i);
    setRemoveOpen(true);
  };

  const confirmRemove = () => {
    const i = removeIndex;
    setRemoveOpen(false);
    // Its upload group goes with it, so the list of documents stops asking for its return
    // memo, and the memo leaves this browser and the case.
    if (!removeRecord("cheque", i)) return;
    const remaining = debits.length - 1;
    let a = index;
    if (i < a) a -= 1;
    setActive(Math.max(0, Math.min(a, remaining - 1)));
  };

  return (
    <>
      <FilingMain>
        <FilingPageHeader
          title={t("mandateSection_title")}
          description={t("mandateSection_addTheDebitMandateOnce")}
        />

        {/* The mandate: once for the case */}
        <FormCard
          title={t("mandateSection_mandate")}
          description={t("mandateSection_asOnTheMandateForm")}
        >
          <FormRow>
            <FormField label={t("mandateSection_typeOfMandate")} name="mandateType" required>
              <OptionSelect
                value={mandate.type}
                onValueChange={(v) => editMandate("type", v)}
                options={MANDATE_TYPES}
                placeholder={t("mandateSection_selectType")}
                ariaLabel={t("mandateSection_typeOfMandate")}
              />
            </FormField>
            <FormField
              label={t("mandateSection_umrn")}
              name="umrn"
              optional
              tip={t("mandateSection_asPrintedOnTheMandate")}
            >
              <TextField
                value={mandate.umrn}
                onChange={(v) => editMandate("umrn", v)}
                autoComplete="off"
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField
              label={t("mandateSection_dateOfMandate")}
              name="mandateDate"
              required
              error={mandateDateIssue(mandate) ? t("mandateSection_cannotBeAfterToday") : undefined}
            >
              <DateField
                value={mandate.date}
                onChange={(v) => editMandate("date", v)}
                ariaLabel={t("mandateSection_dateOfMandate")}
              />
            </FormField>
            <FormField
              label={t("mandateSection_loanAgreementNumber")}
              name="loanNumber"
              optional
              tip={t("mandateSection_usedToGroupCases")}
            >
              <TextField
                value={mandate.loanNumber}
                onChange={(v) => editMandate("loanNumber", v)}
                autoComplete="off"
              />
            </FormField>
          </FormRow>

          <FormSubhead>{t("mandateSection_accusedsBankDetails")}</FormSubhead>
          <IfscField
            value={mandate.ifsc}
            onChange={editIfsc}
            onFetched={fillFromIfsc}
            fetched={mandate.ifscFetched}
            tip={t("mandateSection_theCodeOfTheAccusedsBranch")}
          />
          <FormRow>
            <FormField label={t("mandateSection_bankName")} name="mandateBankName" required>
              <TextField
                value={mandate.bankName}
                onChange={(v) => editMandate("bankName", v)}
                placeholder={t("mandateSection_accusedsBank")}
              />
            </FormField>
            <FormField label={t("mandateSection_bankBranch")} name="mandateBankBranch" required>
              <TextField
                value={mandate.bankBranch}
                onChange={(v) => editMandate("bankBranch", v)}
                placeholder={t("mandateSection_branchName")}
              />
            </FormField>
          </FormRow>
          <HalfWidth>
            <FormField label={t("mandateSection_bankAccountNumber")} name="mandateAccount" required>
              <TextField
                value={mandate.accountNumber}
                onChange={(v) => editMandate("accountNumber", v)}
                inputMode="numeric"
                autoComplete="off"
              />
            </FormField>
          </HalfWidth>

          <FormField asGroup label={t("mandateSection_isTheMandateBeingFiled")} required>
            <YesNoSegmented
              value={mandate.filed || undefined}
              onValueChange={(v) =>
                update((d) => {
                  d.mandate.filed = v;
                })
              }
              ariaLabel={t("mandateSection_isTheMandateBeingFiled")}
            />
          </FormField>
          {mandate.filed === "no" ? (
            <FormField
              label={t("mandateSection_reasonTheMandateIsNot")}
              name="notFiledReason"
              required
            >
              <Textarea
                value={mandate.notFiledReason}
                onChange={(e) => editMandate("notFiledReason", e.target.value)}
                rows={3}
              />
            </FormField>
          ) : null}
        </FormCard>

        {/* The failed debits: one tab each */}
        <SectionTabs
          tabs={debits.map((d, i) => ({
            id: d.id,
            label: t("mandateSection_failedDebitValue", { value: String(i + 1) }),
            meta: d.amount ? `₹${d.amount}` : undefined,
            status: debitComplete(d, mandate) ? "complete" : "attention",
            removable: debits.length > 1,
          }))}
          activeId={debit.id}
          onSelect={(id) =>
            setActive(
              Math.max(
                0,
                debits.findIndex((d) => d.id === id),
              ),
            )
          }
          onRemove={askRemove}
          addLabel={t("mandateSection_addFailedDebit")}
          onAdd={addDebit}
        />

        <FormCard
          key={debit.id}
          title={t("mandateSection_failedDebitValueDetails", { value: String(index + 1) })}
          description={t("mandateSection_fromTheReturnMemo")}
        >
          <FormRow>
            <FormField
              label={t("mandateSection_amountOfTheTransfer")}
              name="debitAmount"
              required
              tip={t("mandateSection_theAmountTheDebitWasFor")}
              error={issueText(issues.amount)}
            >
              <PrefixInput
                prefix="₹"
                value={debit.amount}
                onChange={(v) => editDebit("amount", v)}
                placeholder={t("mandateSection_enterAmount")}
                inputMode="numeric"
              />
            </FormField>
            <FormField
              label={t("mandateSection_dateTheDebitWasPresented")}
              name="debitPresentDate"
              required
              error={issueText(issues.presentDate)}
            >
              <DateField
                value={debit.presentDate}
                onChange={(v) => editDebit("presentDate", v)}
                ariaLabel={t("mandateSection_dateTheDebitWasPresented")}
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField
              label={t("mandateSection_dateOfDishonour")}
              name="debitDishonourDate"
              required
              tip={t("mandateSection_asOnTheReturnMemo")}
              error={issueText(issues.dishonourDate)}
            >
              <DateField
                value={debit.dishonourDate}
                onChange={(v) => editDebit("dishonourDate", v)}
                ariaLabel={t("mandateSection_dateOfDishonour")}
              />
            </FormField>
            <FormField
              label={t("mandateSection_dateTheBankInformed")}
              name="debitInformedDate"
              required
              help={t("mandateSection_the30DaysForTheDemand")}
              error={issueText(issues.informedDate)}
            >
              <DateField
                value={debit.informedDate}
                onChange={(v) => editDebit("informedDate", v)}
                ariaLabel={t("mandateSection_dateTheBankInformed")}
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField label={t("mandateSection_reasonForReturn")} name="debitReason" required>
              <OptionSelect
                value={debit.returnReason}
                onValueChange={(v) => editDebit("returnReason", v)}
                options={DEBIT_RETURN_REASONS}
                placeholder={t("mandateSection_selectReason")}
                ariaLabel={t("mandateSection_reasonForReturn")}
              />
            </FormField>
            <FormField
              label={t("mandateSection_transactionSequenceNumber")}
              name="debitTransaction"
              optional
            >
              <TextField
                value={debit.transactionNumber}
                onChange={(v) => editDebit("transactionNumber", v)}
                autoComplete="off"
              />
            </FormField>
          </FormRow>

          {debitReasonNeedsCheck(debit) ? (
            <SectionNotice variant="warning" title={t("mandateSection_checkThatS25StillApplies")}>
              {t("mandateSection_section25CoversADebit")}
            </SectionNotice>
          ) : null}
        </FormCard>
      </FilingMain>

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        continueHref={next ? hrefFor(next) : undefined}
        continueLabel={t("mandateSection_continue")}
      />

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={t("mandateSection_removeFailedDebitValue", { value: String(removeIndex + 1) })}
        description={t("mandateSection_areYouSureYouWantTo")}
        confirmLabel={t("mandateSection_yesRemove")}
        onConfirm={confirmRemove}
      />
    </>
  );
}
