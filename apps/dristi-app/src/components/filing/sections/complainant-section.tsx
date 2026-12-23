"use client";

/**
 * Complainant details — one tab per complainant, individual or institution.
 *
 * The complainant's uploaded identity proof, PoA and vakalatnama can be opened beside the
 * form.
 */

import * as React from "react";

import { useFieldPolicy } from "@/components/filing/field-policy";
import { useRouter } from "next/navigation";
import { TriangleAlertIcon } from "lucide-react";

import { ChromeDialogContent } from "@/components/chrome/app-chrome";

import { blankComplainant } from "@/lib/filing/blank";
import { AGE_DIGITS, digitsOnly, emailIssue, nameIssue } from "@/lib/filing/field-rules";
import { useFieldRuleError } from "@/lib/filing/use-field-rule-error";
import { GENDER_OPTIONS } from "@/lib/filing/options";
import { useDropDowns } from "@/lib/filing/use-drop-downs";
import {
  advocateMobileClashes,
  firstComplainantClash,
  mobileConflicts,
} from "@/lib/filing/mobile-conflicts";
import { fetchOnCourtRecord } from "@/lib/filing/registry";
import {
  complainantComplete,
  complainantLabel,
  complainantRuleIssue,
  complainantsMissingCinPan,
  filingAdvocateMobile,
  isCinOrPan,
  normaliseCinPan,
} from "@/lib/filing/selectors";
import { neighbours } from "@/lib/filing/steps";
import { useProfile } from "@/lib/filing/profile";
import { useFiling } from "@/lib/filing/store";
import { useCaseParties } from "@/lib/filing/use-case-parties";
import { useRemoveCaseRecord } from "@/lib/filing/use-remove-case-record";
import type {
  Address,
  Complainant,
  ComplainantType,
  PoaHolder,
  Representative,
} from "@/lib/filing/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { AddressFields } from "@/components/filing/address-fields";
import { goToFirstError } from "@/components/filing/missing-fields";
import { ConfirmDialog } from "@/components/filing/confirm-dialog";
import { FilingFooter } from "@/components/filing/filing-footer";
import { FilingPageHeader } from "@/components/filing/filing-page-header";
import { FilingMain } from "@/components/filing/filing-shell";
import {
  FormCard,
  FormDivider,
  FormRow,
  FormSubhead,
  HalfWidth,
} from "@/components/filing/form-card";
import { FormField } from "@/components/filing/form-field";
import { useLeaveGuard } from "@/components/filing/leave-guard";
import {
  CorrectionInstance,
  useCorrectionInstanceRequest,
  useInCorrection,
} from "@/components/filing/posture";
import { MobileInput, OptionSelect, TextField } from "@/components/filing/inputs";
import { MobileField, useMobileConflictMessage } from "@/components/filing/mobile-field";
import { SectionNotice, UnsavedNotice } from "@/components/filing/notices";
import { RichTextEditor } from "@/components/filing/rich-text-editor";
import { SectionTabs } from "@/components/filing/section-tabs";
import { Segmented, YesNoSegmented } from "@/components/filing/segmented";
import { YesNoChoice } from "@/components/filing/yes-no-choice";
import { useSectionDocuments } from "@/components/filing/documents/use-section-documents";
import {
  SourcePanel,
  ViewSourceButton,
  useSourceOpenState,
} from "@/components/filing/source-panel";
import { useTranslations } from "next-intl";

const COMPLAINANT_TYPES: { value: ComplainantType; label: string }[] = [
  { value: "individual", label: "Individual" },
  { value: "institution", label: "Institution" },
];

export function ComplainantSection() {
  const t = useTranslations();
  const ruleError = useFieldRuleError();
  const dropDowns = useDropDowns();
  const { draft, update, hrefFor } = useFiling();
  const advocateMobile = filingAdvocateMobile(useProfile().profile);
  const { prev, next } = neighbours("complainant");
  const inCorrection = useInCorrection();
  const { unsaved, retryUnsaved, autosaveProps } = useCaseParties("complainant", {
    skipAutosave: inCorrection,
  });
  const removeRecord = useRemoveCaseRecord();

  const complainants = draft.complainants;
  const [activeIndex, setActiveIndex] = React.useState(0);
  const active = Math.min(activeIndex, complainants.length - 1);
  const c = complainants[active];

  const conflicts = mobileConflicts(draft);
  const partyClashAt = firstComplainantClash(conflicts);
  // A party with the advocate's own number stops the step the same way.
  const clashAt = partyClashAt ?? advocateMobileClashes(draft, advocateMobile).complainant;
  const conflictMessage = useMobileConflictMessage();

  /* A scrutiny defect on "Complainant 1 › Age" selects that tab before it takes focus. */
  useCorrectionInstanceRequest("complainant", setActiveIndex);

  /**
   * The source rail is a column beside the form from `xl` up, so it starts expanded
   * there; below that it is a sheet over the form, opened by "View source document".
   */
  const [sourceOpen, setSourceOpen] = useSourceOpenState();
  const [pendingRemove, setPendingRemove] = React.useState<number | null>(null);
  /** The sandbox stand-in for mobile verification — see the dialog at the foot of the file. */
  const [otpOpen, setOtpOpen] = React.useState(false);
  const [otp, setOtp] = React.useState("");

  /* ── CIN / PAN ───────────────────────────────────────────────────────────── */

  const router = useRouter();
  /** Complainants whose CIN / PAN field has been left once — the format error waits for that. */
  const [cinPanVisited, setCinPanVisited] = React.useState<Record<string, boolean>>({});
  /** Where the person was going when the missing CIN / PAN stopped them. */
  const [leaveTo, setLeaveTo] = React.useState<string | null>(null);
  /** Ticked in the warning itself: skipping is allowed once the consequence is understood. */
  const [skipCinPanUnderstood, setSkipCinPanUnderstood] = React.useState(false);
  const skipCinPanId = React.useId();
  const cinPanInput = React.useRef<HTMLInputElement>(null);
  /** "Add CIN or PAN" closed the question — focus lands on the field, not on Continue. */
  const focusCinPan = React.useRef(false);

  /**
   * Every complainant is checked, not just the one on screen: with two tabs open the
   * question would otherwise wave through whichever one is not being looked at.
   */
  const missingCinPan = complainantsMissingCinPan(complainants);
  const hereHref = hrefFor("complainant");
  /* A correction round locks every field scrutiny did not flag, so there would be no
     adding one; the question stands down rather than point at a shut field. */
  const hasMissingCinPan = missingCinPan.length > 0 && !inCorrection;

  /**
   * The field is mandatory but skippable (handover `LIT-18a`): leaving without it is
   * allowed only through the declaration below — asked on
   * Continue and on a jump from the sections rail alike. Back is not moving on, and stays
   * a plain link.
   */
  const askBeforeLeaving = (href: string) => {
    if (href === hereHref || !hasMissingCinPan) return false;
    setSkipCinPanUnderstood(false);
    setLeaveTo(href);
    return true;
  };
  useLeaveGuard(askBeforeLeaving);

  const continueHref = next ? hrefFor(next) : undefined;
  const handleContinue = () => {
    // A number another party already has stops the step; the filer is taken to it.
    if (clashAt !== undefined) {
      setActiveIndex(clashAt);
      return;
    }
    // A value the field rules refuse: shown red already, and this takes the filer to it.
    const ruleAt = complainants.findIndex(complainantRuleIssue);
    if (ruleAt >= 0) {
      setActiveIndex(ruleAt);
      goToFirstError();
      return;
    }
    if (continueHref && !askBeforeLeaving(continueHref)) router.push(continueHref);
  };

  /** The dialog's tick is the same declaration as the field's — recorded the same way. */
  const leaveWithoutCinPan = () => {
    const href = leaveTo;
    const at = new Date().toISOString();
    update((d) => {
      for (const i of missingCinPan) {
        d.complainants[i].entCinPanSkippedAt = at;
        d.complainants[i].entCinPan = "";
      }
    });
    setLeaveTo(null);
    if (href) router.push(href);
  };

  /** Back to the first complainant that is actually missing one, on its field. */
  const addCinPan = () => {
    focusCinPan.current = true;
    if (missingCinPan[0] !== undefined) setActiveIndex(missingCinPan[0]);
    setLeaveTo(null);
  };

  const cinPanError =
    cinPanVisited[c.id] && c.entCinPan && !isCinOrPan(c.entCinPan)
      ? t("complainantSection_enterA21CharacterCinOr")
      : undefined;

  /* ── writes ──────────────────────────────────────────────────────────────── */

  const set = <K extends keyof Complainant>(key: K, value: Complainant[K]) =>
    update((d) => {
      d.complainants[active][key] = value;
    });

  /** Changing the number retires the check that was run against the old one. */
  const setMobile = (value: string) =>
    update((d) => {
      const target = d.complainants[active];
      if (value !== target.mobile) target.verified = false;
      target.mobile = value;
    });

  const setRes = (value: Address) =>
    update((d) => {
      d.complainants[active].res = value;
    });

  const setPoa = <K extends keyof PoaHolder>(key: K, value: PoaHolder[K]) =>
    update((d) => {
      d.complainants[active].poaHolder[key] = value;
    });

  const setRep = <K extends keyof Representative>(key: K, value: Representative[K]) =>
    update((d) => {
      d.complainants[active].rep[key] = value;
    });

  const addComplainant = () => {
    update((d) => {
      d.complainants.push(blankComplainant());
    });
    setActiveIndex(complainants.length);
  };

  const removeComplainant = (index: number) => {
    if (!removeRecord("party", index)) return;
    setActiveIndex(Math.min(active, complainants.length - 2));
  };

  /* ── source panel ────────────────────────────────────────────────────────── */

  // This complainant's ID card and PoA papers, beside the form: the same slots the
  // Documents step shows. The Vakalatnama is the Advocate section's.
  const documents = useSectionDocuments("complainant", active);
  /** Appearing in person settles the PoA question — see the note on the control. */
  const inPerson = c.pip === "yes";
  // A host whose cases are all advocate-filed doesn't ask (bulk filing).
  const pipAsked = useFieldPolicy()?.partyInPerson !== false;

  /**
   * One step, not two: the OTP is what authorises reading a saved record back onto the
   * screen, so verifying and fetching cannot sensibly be separate buttons. Nothing found
   * is the ordinary case, not a failure — the screen says so and the person types on.
   */
  React.useEffect(() => {
    if (inPerson && c.poa === "yes") {
      update((d) => {
        d.complainants[active].poa = "no";
      });
    }
  }, [inPerson, c.poa, active, update]);

  const verifyAndFetch = async () => {
    const record = await fetchOnCourtRecord(c.mobile);
    update((d) => {
      const target = d.complainants[active];
      target.verified = true;
      target.fetched = !!record;
      if (!record) return;
      // Anything already typed is the person's own and is left alone.
      if (!target.name.trim()) target.name = record.name;
      if (!target.email.trim()) target.email = record.email;
      if (!target.age.trim()) target.age = record.age;
      if (!target.res.line1.trim()) target.res = { ...record.address };
    });
    setOtp("");
    setOtpOpen(false);
  };

  return (
    <>
      <FilingMain sourceOpen={sourceOpen} {...autosaveProps}>
        <FilingPageHeader
          title={t("complainantSection_complainantDetails")}
          description={t("complainantSection_whoIsBringingThisComplaintAnd")}
        />

        {unsaved.length > 0 ? (
          <UnsavedNotice
            labels={unsaved.map((x) => complainantLabel(x, complainants.indexOf(x)))}
            error={unsaved[0].syncError ?? unsaved[0].poaSyncError ?? ""}
            noun="details"
            onRetry={() => void retryUnsaved()}
          />
        ) : null}

        <SectionTabs
          tabs={complainants.map((cp, i) => ({
            id: cp.id,
            label: complainantLabel(cp, i),
            status: complainantComplete(cp) ? "complete" : "attention",
            removable: complainants.length > 1,
          }))}
          activeId={c.id}
          onSelect={(id) => {
            const i = complainants.findIndex((cp) => cp.id === id);
            if (i >= 0) setActiveIndex(i);
          }}
          onRemove={(id) => {
            const i = complainants.findIndex((cp) => cp.id === id);
            if (i >= 0) setPendingRemove(i);
          }}
          addLabel={t("complainantSection_addComplainant")}
          onAdd={addComplainant}
          trailing={!sourceOpen ? <ViewSourceButton onClick={() => setSourceOpen(true)} /> : null}
        />

        <CorrectionInstance value={active}>
          {/* Representation & type */}
          <FormCard title={t("complainantSection_representationType")}>
            {pipAsked || c.pip === "yes" ? (
              <FormField asGroup label={t("complainantSection_isThisComplainantAppearingInPerson")}>
                <YesNoSegmented
                  value={c.pip}
                  onValueChange={(v) => set("pip", v)}
                  ariaLabel={t("complainantSection_isThisComplainantAppearingInPerson")}
                />
              </FormField>
            ) : null}
            <FormField asGroup label={t("complainantSection_complainantType")}>
              <Segmented
                value={c.type}
                onValueChange={(v) => set("type", v)}
                options={COMPLAINANT_TYPES}
                ariaLabel={t("complainantSection_complainantType")}
              />
            </FormField>
          </FormCard>

          {c.type === "individual" ? (
            <>
              {/* Contact */}
              <FormCard
                title={t("complainantSection_contact")}
                description={t("complainantSection_useTheComplainantsOwnNumberAnd")}
              >
                {/* Why the number matters, said before it is typed. An Alert-based notice,
                  not a Banner: the DS keeps Banner for page-wide conditions, and this
                  explains one field. Not dismissible; it governs a required field. */}
                <SectionNotice variant="info">
                  {t("complainantSection_theComplainantVerifiesThisNumberWhen")}
                </SectionNotice>
                {/* Email sat under Basic details, two cards from the number it belongs
                  beside. Both are how this person is reached; they are asked together. */}
                <FormRow>
                  <MobileField
                    label={t("complainantSection_mobileNumber")}
                    name="mobile"
                    required
                    value={c.mobile}
                    onChange={setMobile}
                    advocateMobile={advocateMobile}
                    conflict={conflictMessage(conflicts.complainant[active])}
                  />
                  <FormField
                    label={t("complainantSection_emailAddress")}
                    name="email"
                    optional
                    error={ruleError(emailIssue(c.email))}
                  >
                    <TextField
                      type="email"
                      value={c.email}
                      onChange={(v) => set("email", v)}
                      placeholder="optional@example.com"
                      autoComplete="email"
                    />
                  </FormField>
                </FormRow>

                {/* Verify & fetch details removed — the phone number is collected as
                 contact information, not as a lookup key. */}
              </FormCard>

              {/* Basic details */}
              {/* Who this person is; how to reach them is the card above. */}
              <FormCard title={t("complainantSection_basicDetails")}>
                <FormRow>
                  <FormField
                    label={t("complainantSection_fullName")}
                    name="name"
                    required
                    error={ruleError(nameIssue(c.name))}
                  >
                    <TextField
                      value={c.name}
                      onChange={(v) => set("name", v)}
                      placeholder={t("complainantSection_asPrintedOnTheCheque")}
                      autoComplete="name"
                    />
                  </FormField>
                  <FormField label={t("complainantSection_age")} name="age" required>
                    <TextField
                      value={c.age}
                      onChange={(v) => set("age", digitsOnly(v, AGE_DIGITS))}
                      placeholder={t("complainantSection_eG47")}
                      inputMode="numeric"
                    />
                  </FormField>
                </FormRow>
                <FormRow>
                  <FormField label={t("complainantSection_gender")} name="gender" optional>
                    <OptionSelect
                      value={c.gender}
                      onValueChange={(v) => set("gender", v as Complainant["gender"])}
                      options={GENDER_OPTIONS}
                      placeholder={t("complainantSection_select")}
                    />
                  </FormField>
                  <FormField
                    asGroup
                    label={t("complainantSection_differentlyAbled")}
                    name="differentlyAbled"
                    optional
                  >
                    <YesNoChoice
                      value={c.differentlyAbled}
                      onValueChange={(v) =>
                        set("differentlyAbled", v as Complainant["differentlyAbled"])
                      }
                      ariaLabel={t("complainantSection_isTheComplainantDifferentlyAbled")}
                      name={`complainant-${c.id}-differently-abled`}
                    />
                  </FormField>
                </FormRow>
              </FormCard>

              {/* Residential address */}
              <FormCard
                title={t("complainantSection_residentialAddress")}
                description={t("complainantSection_whereTheComplainantCurrentlyLives")}
              >
                <AddressFields name="res" value={c.res} onChange={setRes} />
                <FormField
                  asGroup
                  name="permSame"
                  label={t("complainantSection_isThePermanentAddressTheSame")}
                >
                  <YesNoSegmented
                    value={c.permSame}
                    onValueChange={(v) => set("permSame", v)}
                    ariaLabel={t("complainantSection_isThePermanentAddressTheSame")}
                  />
                </FormField>
              </FormCard>

              {c.permSame === "no" ? (
                <FormCard title={t("complainantSection_permanentAddress")}>
                  <AddressFields name="perm" value={c.perm} onChange={(v) => set("perm", v)} />
                </FormCard>
              ) : null}

              {/* Power of attorney */}
              <FormCard title={t("complainantSection_powerOfAttorneyPoA")}>
                <FormField
                  asGroup
                  name="poa"
                  label={t("complainantSection_hasTheComplainantAuthorisedAnyPerson")}
                  help={
                    inPerson
                      ? t("complainantSection_answeredByTheComplainantAppearingIn")
                      : undefined
                  }
                >
                  <YesNoSegmented
                    value={inPerson ? "no" : c.poa}
                    onValueChange={(v) => set("poa", v)}
                    ariaLabel={t("complainantSection_hasTheComplainantAuthorisedAnyPerson")}
                    disabled={inPerson}
                  />
                </FormField>

                {!inPerson && c.poa === "yes" ? (
                  <>
                    <FormDivider />
                    <FormSubhead>{t("complainantSection_poAHolderDetails")}</FormSubhead>
                    <HalfWidth>
                      <MobileField
                        label={t("complainantSection_poAHolderMobileNumber")}
                        name="poaHolder.mobile"
                        required
                        value={c.poaHolder.mobile}
                        onChange={(v) => setPoa("mobile", v)}
                        conflict={conflictMessage(conflicts.poaHolder[active], true)}
                      />
                    </HalfWidth>
                    <FormRow>
                      <FormField
                        label={t("complainantSection_poAHolderFullName")}
                        name="poaHolder.name"
                        required
                        error={ruleError(nameIssue(c.poaHolder.name))}
                      >
                        <TextField
                          value={c.poaHolder.name}
                          onChange={(v) => setPoa("name", v)}
                          placeholder={t("complainantSection_fullName")}
                        />
                      </FormField>
                      <FormField
                        label={t("complainantSection_poAHolderAge")}
                        name="poaHolder.age"
                        required
                      >
                        <TextField
                          value={c.poaHolder.age}
                          onChange={(v) => setPoa("age", digitsOnly(v, AGE_DIGITS))}
                          placeholder={t("complainantSection_eG52")}
                          inputMode="numeric"
                        />
                      </FormField>
                    </FormRow>
                    <FormSubhead>
                      {t("complainantSection_poAHoldersResidentialAddress")}
                    </FormSubhead>
                    <AddressFields
                      name="poaHolder.res"
                      value={c.poaHolder.res}
                      onChange={(v) => setPoa("res", v)}
                    />
                    <FormField
                      asGroup
                      label={t("complainantSection_isThePoAHoldersPermanent")}
                      name="poaHolder.permSame"
                    >
                      <YesNoSegmented
                        value={c.poaHolder.permSame}
                        onValueChange={(v) => setPoa("permSame", v)}
                        ariaLabel={t("complainantSection_isThePoAHoldersPermanent")}
                      />
                    </FormField>
                    {c.poaHolder.permSame === "no" ? (
                      <>
                        <FormSubhead>
                          {t("complainantSection_poAHoldersPermanentAddress")}
                        </FormSubhead>
                        <AddressFields
                          name="poaHolder.perm"
                          value={c.poaHolder.perm}
                          onChange={(v) => setPoa("perm", v)}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
              </FormCard>
            </>
          ) : (
            <>
              {/* Institution details */}
              <FormCard title={t("complainantSection_institutionDetails")}>
                <FormRow>
                  <FormField label={t("complainantSection_typeOfEntity")} name="entType" required>
                    <OptionSelect
                      value={c.entType}
                      onValueChange={(v) => set("entType", v)}
                      options={dropDowns.complainantEntityType}
                      placeholder={t("complainantSection_selectType")}
                    />
                  </FormField>
                  <FormField label={t("complainantSection_entityName")} name="entName" required>
                    <TextField
                      value={c.entName}
                      onChange={(v) => set("entName", v)}
                      placeholder={t("complainantSection_registeredName")}
                    />
                  </FormField>
                </FormRow>
                <FormRow>
                  <FormField label={t("complainantSection_contactNumber")} name="entPhone" optional>
                    <MobileInput value={c.entPhone} onChange={(v) => set("entPhone", v)} />
                  </FormField>
                  <FormField
                    label={t("complainantSection_emailAddress")}
                    name="entEmail"
                    optional
                    error={ruleError(emailIssue(c.entEmail))}
                  >
                    <TextField
                      type="email"
                      value={c.entEmail}
                      onChange={(v) => set("entEmail", v)}
                      placeholder="optional@example.com"
                      autoComplete="email"
                    />
                  </FormField>
                </FormRow>
                <HalfWidth className="flex flex-col gap-3">
                  <FormField
                    label={t("complainantSection_cinOrPan")}
                    name="entCinPan"
                    required
                    help={t("complainantSection_thisWillBeUsedToIdentify")}
                    error={c.entCinPanSkippedAt ? undefined : cinPanError}
                  >
                    <TextField
                      ref={cinPanInput}
                      value={c.entCinPan}
                      onChange={(v) => set("entCinPan", normaliseCinPan(v))}
                      onBlur={() => setCinPanVisited((v) => ({ ...v, [c.id]: true }))}
                      placeholder={t("complainantSection_21CharacterCinOr10Character")}
                      autoCapitalize="characters"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={!!c.entCinPanSkippedAt}
                    />
                  </FormField>
                  {/* Mandatory, but skippable by declaration (`LIT-18a`). The declaration is
                    the skip — it is recorded on the filing, and it turns the field off.
                    An option of the field, so it sits in the field's column, quietly. */}
                  <Label
                    htmlFor={`${skipCinPanId}-${c.id}`}
                    className="items-start gap-2 text-body-compact font-normal text-muted-foreground"
                  >
                    <Checkbox
                      id={`${skipCinPanId}-${c.id}`}
                      checked={!!c.entCinPanSkippedAt}
                      onCheckedChange={(checked) =>
                        update((d) => {
                          const target = d.complainants[active];
                          target.entCinPanSkippedAt =
                            checked === true ? new Date().toISOString() : null;
                          if (checked === true) target.entCinPan = "";
                        })
                      }
                      className="mt-0.5"
                    />
                    {/* Wraps to several lines — the Label's own leading-none would collide. */}
                    <span className="leading-normal">
                      {t("complainantSection_skipIUnderstandThisCaseWont")}
                    </span>
                  </Label>
                </HalfWidth>
              </FormCard>

              {/* Registered address */}
              <FormCard title={t("complainantSection_registeredAddress")}>
                <AddressFields
                  name="entAddr"
                  value={c.entAddr}
                  onChange={(v) => set("entAddr", v)}
                />
              </FormCard>

              {/* Authorised representative */}
              <FormCard
                title={t("complainantSection_authorisedRepresentative")}
                description={t("complainantSection_thePersonAuthorisedToActFor")}
              >
                <HalfWidth>
                  <MobileField
                    label={t("complainantSection_mobileNumber")}
                    name="rep.mobile"
                    required
                    value={c.rep.mobile}
                    onChange={(v) => setRep("mobile", v)}
                    advocateMobile={advocateMobile}
                  />
                </HalfWidth>
                <FormRow>
                  <FormField
                    label={t("complainantSection_fullName")}
                    name="rep.name"
                    required
                    error={ruleError(nameIssue(c.rep.name))}
                  >
                    <TextField
                      value={c.rep.name}
                      onChange={(v) => setRep("name", v)}
                      placeholder={t("complainantSection_fullName")}
                    />
                  </FormField>
                  <FormField label={t("complainantSection_age")} name="rep.age" required>
                    <TextField
                      value={c.rep.age}
                      onChange={(v) => setRep("age", digitsOnly(v, AGE_DIGITS))}
                      placeholder={t("complainantSection_eG47")}
                      inputMode="numeric"
                    />
                  </FormField>
                </FormRow>
                <HalfWidth>
                  <FormField
                    label={t("complainantSection_designation")}
                    name="rep.designation"
                    required
                  >
                    <TextField
                      value={c.rep.designation}
                      onChange={(v) => setRep("designation", v)}
                      placeholder={t("complainantSection_eGManagingDirector")}
                    />
                  </FormField>
                </HalfWidth>
                <HalfWidth>
                  <FormField
                    label={t("complainantSection_emailAddress")}
                    name="rep.email"
                    optional
                    error={ruleError(emailIssue(c.rep.email))}
                  >
                    <TextField
                      type="email"
                      value={c.rep.email}
                      onChange={(v) => setRep("email", v)}
                      placeholder="optional@example.com"
                      autoComplete="email"
                    />
                  </FormField>
                </HalfWidth>
                <FormRow>
                  <FormField label={t("complainantSection_gender")} name="rep.gender" optional>
                    <OptionSelect
                      value={c.rep.gender}
                      onValueChange={(v) => setRep("gender", v as Representative["gender"])}
                      options={GENDER_OPTIONS}
                      placeholder={t("complainantSection_select")}
                    />
                  </FormField>
                  <FormField
                    asGroup
                    label={t("complainantSection_differentlyAbled")}
                    name="rep.differentlyAbled"
                    optional
                  >
                    <YesNoChoice
                      value={c.rep.differentlyAbled}
                      onValueChange={(v) =>
                        setRep("differentlyAbled", v as Representative["differentlyAbled"])
                      }
                      ariaLabel={t("complainantSection_isTheRepresentativeDifferentlyAbled")}
                      name={`complainant-${c.id}-rep-differently-abled`}
                    />
                  </FormField>
                </FormRow>
                <FormSubhead>{t("complainantSection_representativesAddress")}</FormSubhead>
                <AddressFields
                  name="rep.addr"
                  value={c.rep.addr}
                  onChange={(v) => setRep("addr", v)}
                />
              </FormCard>
            </>
          )}

          {/* Affidavit — only when appearing without an advocate */}
          {c.pip === "yes" ? (
            <FormCard
              title={t("complainantSection_affidavitForAppearingAsPartyIn")}
              description={t("complainantSection_preFilledFromTheStandardTemplate")}
            >
              <RichTextEditor
                value={c.affidavit}
                onChange={(html) => set("affidavit", html)}
                ariaLabel={t("complainantSection_affidavitForAppearingAsPartyIn")}
              />
            </FormCard>
          ) : null}
        </CorrectionInstance>
      </FilingMain>

      <FilingFooter
        backHref={prev ? hrefFor(prev) : undefined}
        onContinue={continueHref ? handleContinue : undefined}
        continueBlocked={clashAt !== undefined}
        continueHint={t(
          partyClashAt !== undefined
            ? "mobileConflict_continueHint"
            : "mobileConflict_advocateContinueHint",
        )}
      />

      <SourcePanel
        open={sourceOpen}
        onOpenChange={setSourceOpen}
        title={sourceDocLabel}
        chips={uploadedDocs.map(({ doc, slot }) => ({
          id: doc,
          label: slot?.file?.name ?? slot?.label ?? PARTY_DOC_LABELS[doc],
          active: doc === shownDoc,
          onClick: () => setSourceDoc(doc),
        }))}
        file={sourceSlot?.file ?? null}
        backendDoc={
          sourceSlot?.caseDocumentId && draft.caseId
            ? { caseId: draft.caseId, caseDocumentId: sourceSlot.caseDocumentId }
            : undefined
        }
        uploadHref={hrefFor("upload")}
        imageAlt={`Uploaded ${sourceSlot?.label ?? "document"}`}
        note={t("complainantSection_shownFromYourUploadedDocument")}
      />

      {/* Mobile verification — the sandbox stand-in, shown as one. Nothing is sent, so the
          dialog says so in place and the field afterwards says so too. */}
      <Dialog
        open={otpOpen}
        onOpenChange={(open) => {
          setOtpOpen(open);
          if (!open) setOtp("");
        }}
      >
        <ChromeDialogContent
          mobileSheet
          className="sm:max-w-md"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{t("complainantSection_verifyFetchDetails")}</DialogTitle>
            <DialogDescription>
              {t("complainantSection_thisConfirmsTheNumberTheCourt", {
                complainantLabel: complainantLabel(c, active),
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="complainant-otp" className="text-body-compact">
              {t("complainantSection_enterOtp")}
            </Label>
            <InputOTP
              id="complainant-otp"
              maxLength={6}
              value={otp}
              onChange={setOtp}
              containerClassName="gap-2"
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

          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={otp.length < 6}
            onClick={() => void verifyAndFetch()}
          >
            {t("complainantSection_verifyFetchDetails")}
          </Button>
        </ChromeDialogContent>
      </Dialog>

      {/* Leaving while some institutional complainant has no CIN or PAN. */}
      <Dialog
        open={leaveTo !== null}
        onOpenChange={(open) => {
          if (!open) setLeaveTo(null);
        }}
      >
        <ChromeDialogContent
          mobileSheet
          onInteractOutside={(event) => event.preventDefault()}
          className="sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            if (!focusCinPan.current) return;
            focusCinPan.current = false;
            event.preventDefault();
            cinPanInput.current?.focus();
          }}
        >
          <DialogHeader>
            <span
              aria-hidden
              className="mb-2 flex size-10 shrink-0 items-center justify-center rounded-lg bg-warning-muted text-warning-muted-foreground"
            >
              <TriangleAlertIcon className="size-5" />
            </span>
            <DialogTitle>{t("complainantSection_continueWithoutACinOrPan")}</DialogTitle>
            <DialogDescription>{t("complainantSection_theCinOrPanIsUsed")}</DialogDescription>
          </DialogHeader>
          {/* The acknowledgement is its own recessed well — a hairline, since it holds a control. */}
          <Label
            htmlFor={skipCinPanId}
            className="items-start gap-3 rounded-lg border border-hairline bg-surface-sunken p-4 font-normal text-foreground"
          >
            <Checkbox
              id={skipCinPanId}
              checked={skipCinPanUnderstood}
              onCheckedChange={(checked) => setSkipCinPanUnderstood(checked === true)}
              className="mt-0.5"
            />
            {/* Wraps to several lines — the Label's own leading-none would collide. */}
            <span className="leading-normal">
              {t("complainantSection_iUnderstandThatWithoutItThis")}
            </span>
          </Label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={addCinPan}>
              {t("complainantSection_addCinOrPan")}
            </Button>
            <Button
              type="button"
              onClick={leaveWithoutCinPan}
              disabled={!skipCinPanUnderstood}
              aria-disabled={!skipCinPanUnderstood || undefined}
            >
              {t("complainantSection_continueWithoutIt")}
            </Button>
          </DialogFooter>
        </ChromeDialogContent>
      </Dialog>

      <ConfirmDialog
        note={t("complainantSection_thisCannotBeUndone")}
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title={
          pendingRemove !== null && complainants[pendingRemove]
            ? t("complainantSection_removeComplainantLabel", {
                complainantLabel: complainantLabel(complainants[pendingRemove], pendingRemove),
              })
            : t("complainantSection_removeComplainant")
        }
        description={t("complainantSection_areYouSureYouWantTo")}
        onConfirm={() => {
          if (pendingRemove !== null) removeComplainant(pendingRemove);
          setPendingRemove(null);
        }}
      />
    </>
  );
}
