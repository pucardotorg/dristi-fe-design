"use client";

/**
 * Accused details — who the complaint is against, how the court can reach them, and
 * where process should be served.
 *
 * Source: demo "Accused Details" screen. One tab per accused; Continue is guarded, because
 * an accused with no phone or email makes the summons harder to deliver: the filer is shown
 * what that costs and must confirm it before the filing moves on.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { InfoIcon } from "lucide-react";

import { ChromeDialogContent } from "@/components/chrome/app-chrome";

import { blankAccused } from "@/lib/filing/blank";
import { nameIssue } from "@/lib/filing/field-rules";
import { useFieldRuleError } from "@/lib/filing/use-field-rule-error";
import { ACCUSED_TYPES } from "@/lib/filing/options";
import { useDropDowns } from "@/lib/filing/use-drop-downs";
import {
  accusedComplete,
  accusedContactUnknownDeclared,
  accusedHasContact,
  accusedLabel,
  accusedRuleIssue,
  filingAdvocateMobile,
} from "@/lib/filing/selectors";
import { goToFirstError } from "@/components/filing/missing-fields";
import { useProfile } from "@/lib/filing/profile";
import { nameList } from "@/lib/filing/format";
import {
  advocateMobileClashes,
  firstAccusedClash,
  mobileConflicts,
} from "@/lib/filing/mobile-conflicts";
import { neighbours } from "@/lib/filing/steps";
import { useFiling } from "@/lib/filing/store";
import { useDraftProgress } from "@/lib/filing/use-draft-progress";
import { removePartyFromCase, useCaseParties } from "@/lib/filing/use-case-parties";
import type { Accused, AccusedType } from "@/lib/filing/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import { FormCard, FormRow, HalfWidth } from "@/components/filing/form-card";
import { FormField } from "@/components/filing/form-field";
import { useMobileConflictMessage } from "@/components/filing/mobile-field";
import {
  CorrectionInstance,
  useCorrectionInstanceRequest,
  useInCorrection,
} from "@/components/filing/posture";
import { OptionSelect, TextField } from "@/components/filing/inputs";
import { SectionNotice, UnsavedNotice } from "@/components/filing/notices";
import {
  AddressBlockList,
  ContactList,
  RepresentativeList,
} from "@/components/filing/repeat-lists";
import { SectionTabs } from "@/components/filing/section-tabs";
import { YesNoSegmented } from "@/components/filing/segmented";
import { useTranslations } from "next-intl";

export function AccusedSection() {
  const t = useTranslations();
  const ruleError = useFieldRuleError();
  const dropDowns = useDropDowns();
  const { draft, update, hrefFor } = useFiling();
  const advocateMobile = filingAdvocateMobile(useProfile().profile);
  const router = useRouter();
  const { prev, next } = neighbours("accused");
  const inCorrection = useInCorrection();
  const { unsaved, retryUnsaved, autosaveProps } = useCaseParties("accused", {
    skipAutosave: inCorrection,
  });
  const { progress, dismiss } = useDraftProgress();

  // Tracked by id, so removing an accused cannot leave the tabs pointing at a stale index.
  const [activeId, setActiveId] = React.useState(() => draft.accused[0]?.id ?? "");
  const [noContactOpen, setNoContactOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [confirmChecked, setConfirmChecked] = React.useState(false);
  const [pendingRemove, setPendingRemove] = React.useState<string | null>(null);
  // Held apart from `pendingRemove` so the title stays put while the dialog animates out.
  const [pendingRemoveLabel, setPendingRemoveLabel] = React.useState("");

  const found = draft.accused.findIndex((x) => x.id === activeId);
  const index = found >= 0 ? found : draft.accused.length - 1;
  const a = draft.accused[index];
  const isIndividual = a.type === "individual";

  const conflicts = mobileConflicts(draft);
  const partyClashAt = firstAccusedClash(conflicts);
  // A party with the advocate's own number stops the step the same way.
  const clashAt = partyClashAt ?? advocateMobileClashes(draft, advocateMobile).accused;
  const conflictMessage = useMobileConflictMessage();

  const confirmCheckboxId = React.useId();
  const confirmStatementId = React.useId();

  useCorrectionInstanceRequest("accused", (instance) => {
    const acc = draft.accused[instance];
    if (acc) setActiveId(acc.id);
  });

  const setField = <K extends keyof Accused>(key: K, value: Accused[K]) =>
    update((d) => {
      d.accused[index][key] = value;
    });

  const addAccused = () => {
    const created = blankAccused();
    update((d) => {
      d.accused.push(created);
    });
    setActiveId(created.id);
  };

  const askRemove = (id: string) => {
    const i = draft.accused.findIndex((x) => x.id === id);
    if (i < 0 || draft.accused.length <= 1) return;
    setPendingRemoveLabel(accusedLabel(draft.accused[i], i));
    setPendingRemove(id);
  };

  const removeAccused = (id: string) => {
    if (draft.accused.length <= 1) return;
    const i = draft.accused.findIndex((x) => x.id === id);
    if (i < 0) return;
    const fallback = draft.accused[i + 1] ?? draft.accused[i - 1];
    removePartyFromCase(draft.caseId, draft.accused[i]);
    update((d) => {
      d.accused.splice(i, 1);
    });
    if (id === activeId && fallback) setActiveId(fallback.id);
  };

  const goToNext = () => {
    setNoContactOpen(false);
    setConfirmOpen(false);
    router.push(hrefFor(next ?? "cheque"));
  };

  /**
   * Every accused is checked, not just the one on screen: with two tabs open the guard
   * would otherwise wave through whichever one is not being looked at.
   */
  const missingContact = draft.accused.filter((acc) => !accusedHasContact(acc));
  const missingNames = nameList(
    draft.accused.flatMap((acc, i) => (accusedHasContact(acc) ? [] : [accusedLabel(acc, i)])),
  );

  const handleContinue = () => {
    // A number another party already has stops the step; the filer is taken to it.
    if (clashAt !== undefined) {
      setActiveId(draft.accused[clashAt].id);
      return;
    }
    // A value the field rules refuse: shown red already, and this takes the filer to it.
    const withRuleIssue = draft.accused.find(accusedRuleIssue);
    if (withRuleIssue) {
      setActiveId(withRuleIssue.id);
      goToFirstError();
      return;
    }
    // Already declared for every one missing a contact: the filer is not asked twice.
    if (missingContact.every(accusedContactUnknownDeclared)) {
      goToNext();
      return;
    }
    setConfirmChecked(false);
    setNoContactOpen(true);
  };

  /** Send the person to the first accused that is actually missing a contact. */
  const goToMissing = () => {
    setNoContactOpen(false);
    setConfirmOpen(false);
    if (missingContact[0]) setActiveId(missingContact[0].id);
  };

  const proceedWithoutDetails = () => {
    setNoContactOpen(false);
    setConfirmChecked(false);
    setConfirmOpen(true);
  };

  /** The tick is a declaration for the court, so it is kept on each accused it names. */
  const confirmWithoutDetails = () => {
    const at = new Date().toISOString();
    const ids = new Set(missingContact.map((acc) => acc.id));
    update((d) => {
      for (const acc of d.accused) if (ids.has(acc.id)) acc.contactUnknownDeclaredAt = at;
    });
    goToNext();
  };

  return (
    <>
      <FilingMain {...autosaveProps}>
        <FilingPageHeader
          title={t("accusedSection_accusedDetails")}
          description={t("accusedSection_addThePersonOrEntityThis")}
        />

        {unsaved.length > 0 ? (
          <UnsavedNotice
            labels={unsaved.map((x) => accusedLabel(x, draft.accused.indexOf(x)))}
            error={unsaved[0].syncError ?? ""}
            noun="details"
            onRetry={() => void retryUnsaved()}
          />
        ) : null}

        <SectionTabs
          tabs={draft.accused.map((acc, i) => ({
            id: acc.id,
            label: `Accused ${i + 1}`,
            meta: acc.name || undefined,
            status: accusedComplete(acc) ? "complete" : "attention",
            removable: draft.accused.length > 1,
          }))}
          activeId={a.id}
          onSelect={setActiveId}
          onRemove={askRemove}
          addLabel={t("accusedSection_addAccused")}
          onAdd={addAccused}
        />

        {/* Which accused the fields below belong to, so a check can point at its field. */}
        <CorrectionInstance value={index}>
          {/*
          Identity. "Is the accused a person or an institution?" and "what kind of
          institution?" are two questions: the old single list made you answer the second
          to get past the first, and left "Proprietorship" sitting next to "Individual" as
          though they were the same kind of answer.

          Age is gone. It was optional, nothing downstream read it, and nobody knows the
          age of the person they are suing (owner, 2026-08-19).
        */}
          <FormCard
            title={
              isIndividual
                ? t("accusedSection_accusedValueDetails", { value: String(index + 1) })
                : t("accusedSection_entityDetails")
            }
          >
            <FormRow>
              <FormField label={t("accusedSection_accusedType")} required>
                <OptionSelect
                  value={a.type}
                  onValueChange={(v) => setField("type", v as AccusedType)}
                  options={ACCUSED_TYPES}
                />
              </FormField>
              {isIndividual ? null : (
                <FormField label={t("accusedSection_typeOfEntity")} name="entType" required>
                  <OptionSelect
                    value={a.entType}
                    onValueChange={(v) => setField("entType", v)}
                    options={dropDowns.entityType}
                    placeholder={t("accusedSection_selectType")}
                  />
                </FormField>
              )}
            </FormRow>
            <HalfWidth>
              <FormField
                label={isIndividual ? t("accusedSection_fullName") : t("accusedSection_entityName")}
                name="name"
                required
                error={isIndividual ? ruleError(nameIssue(a.name)) : undefined}
              >
                <TextField
                  value={a.name}
                  onChange={(v) => setField("name", v)}
                  placeholder={t("accusedSection_asItShouldAppearOnThe")}
                  autoComplete="off"
                />
              </FormField>
            </HalfWidth>
          </FormCard>

          {/*
          Who answers for the entity. Under S-141 the company is not summoned alone —
          every person who was in charge of its business when the cheque bounced is
          proceeded against with it, so this is a list, not a field.
        */}
          {isIndividual ? null : (
            <FormCard
              title={t("accusedSection_whoIsSummonedForTheEntity")}
              description={t("accusedSection_directorsPartnersOrOfficersInCharge")}
            >
              <RepresentativeList
                reps={a.reps}
                onChange={(reps) => setField("reps", reps)}
                advocateMobile={advocateMobile}
              />
            </FormCard>
          )}

          {/* Contact */}
          <FormCard
            title={t("accusedSection_contactDetails")}
            description={t("accusedSection_whereTheCourtCanReachThe")}
          >
            <ContactList
              contacts={a.contacts}
              onChange={(contacts) => setField("contacts", contacts)}
              advocateMobile={advocateMobile}
              mobileConflicts={conflicts.accused[index]?.map((other) => conflictMessage(other))}
            />
          </FormCard>

          {/* Service addresses */}
          <FormCard title={t("accusedSection_addressDetails")}>
            {!progress.dismissed.accusedAddress ? (
              <SectionNotice variant="info" onDismiss={() => dismiss("accusedAddress")}>
                {t("accusedSection_theSummonsGoesToEveryAddress")}
              </SectionNotice>
            ) : null}
            <AddressBlockList
              blocks={a.addresses}
              onChange={(addresses) => setField("addresses", addresses)}
            />
          </FormCard>

          {/* Jurisdiction */}
          <FormCard title={t("accusedSection_jurisdiction")}>
            <FormField
              asGroup
              name="jurisdiction"
              label={t("accusedSection_doesTheAccusedResideWithinThe")}
              help={t("accusedSection_theCourtDecidesJurisdictionOnThe")}
            >
              <YesNoSegmented
                value={a.jurisdiction}
                onValueChange={(v) => setField("jurisdiction", v)}
                ariaLabel={t("accusedSection_doesTheAccusedResideWithinThe")}
              />
            </FormField>
          </FormCard>
        </CorrectionInstance>
      </FilingMain>

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        onContinue={handleContinue}
        continueBlocked={clashAt !== undefined}
        continueHint={t(
          partyClashAt !== undefined
            ? "mobileConflict_continueHint"
            : "mobileConflict_advocateContinueHint",
        )}
      />

      {/* Continue while some accused — named here — has no phone or email. */}
      <Dialog open={noContactOpen} onOpenChange={setNoContactOpen}>
        <ChromeDialogContent
          mobileSheet
          className="sm:max-w-lg"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-info-muted text-info-muted-foreground"
              >
                <InfoIcon className="size-5" />
              </span>
              <DialogTitle>{t("accusedSection_noContactDetailsAdded")}</DialogTitle>
            </div>
            <DialogDescription>
              {t("accusedSection_noPhoneNumberOrEmailHas", { missingNames })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={proceedWithoutDetails}>
              {t("accusedSection_proceedWithoutDetails")}
            </Button>
            <Button type="button" onClick={goToMissing}>
              {t("accusedSection_addDetails")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      {/* The confirmation itself — the court is told this was a considered choice. */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <ChromeDialogContent
          mobileSheet
          aria-describedby={confirmStatementId}
          className="sm:max-w-lg"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{t("accusedSection_confirmProceedWithoutDetails")}</DialogTitle>
          </DialogHeader>
          <Label
            htmlFor={confirmCheckboxId}
            id={confirmStatementId}
            className="items-start gap-3 font-normal text-foreground"
          >
            <Checkbox
              id={confirmCheckboxId}
              checked={confirmChecked}
              onCheckedChange={(checked) => setConfirmChecked(checked === true)}
              className="mt-0.5"
            />
            {/* Wraps to several lines — the Label's own leading-none would collide. */}
            <span className="leading-normal">
              {t("accusedSection_iConfirmThatIHaveNo", { missingNames })}
            </span>
          </Label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={goToMissing}>
              {t("accusedSection_addDetails")}
            </Button>
            <Button
              type="button"
              onClick={confirmWithoutDetails}
              disabled={!confirmChecked}
              aria-disabled={!confirmChecked || undefined}
            >
              {t("accusedSection_confirm")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      <ConfirmDialog
        note={t("accusedSection_thisCannotBeUndone")}
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title={`Remove ${pendingRemoveLabel || "accused"}`}
        description={t("accusedSection_areYouSureYouWantTo")}
        confirmLabel={t("accusedSection_yesRemove")}
        onConfirm={() => {
          if (pendingRemove) removeAccused(pendingRemove);
          setPendingRemove(null);
        }}
      />
    </>
  );
}
