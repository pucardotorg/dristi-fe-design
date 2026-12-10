"use client";

/**
 * **Paper signing, as two stages of the signing window** (owner, 2026-12-09; brief
 * `docs/design/proposals/paper-signing-otp.md`).
 *
 * `PaperSignersStage` — the complaint PDF to print, first, and who has to sign it. A
 *   complainant with no number on file gets one here, in the row, because leaving the
 *   window for the Complainant section lost the upload.
 * `PaperUploadStage` — the signed copy coming back, and each complainant's OTP, which they
 *   read out and the filer types in (`SIG-05`). The oath is not taken here: where the
 *   state has one, its link goes out with the OTP and each complainant records it on
 *   their own device (`OTH-3`), often while the copy is being scanned.
 *
 * The PDF leads the first stage and is still offered on the second (owner, 2026-12-10):
 * a filer who clicked through without it reached the upload with no way back to the copy.
 *
 * Both take data and callbacks only; `sign-flow-dialog.tsx` holds the state.
 */

import * as React from "react";
import { CheckIcon, DownloadIcon, FileTextIcon, PrinterIcon, UploadIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { MobileField } from "@/components/filing/mobile-field";
import { SectionNotice } from "@/components/filing/notices";
import { StageColumn } from "@/components/filing/sign-stages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { IS_SANDBOX } from "@/lib/data/source";
import { formatBytes } from "@/lib/filing/files";
import type { ComplaintDownloadState } from "@/lib/filing/use-complaint-download";
import type { PhoneConfirmer, StoredFileRef } from "@/lib/filing/types";
import { cn } from "@/lib/utils";

/** The tail of a number, for display: a row never repeats the whole number back. */
function tailOf(mobile: string): string {
  return mobile.replace(/\D/g, "").slice(-4);
}

/** A problem the window reports in place: not connected yet is its own state, not a failure. */
export type PaperProblem = { kind: "not-connected" } | { kind: "failed"; message: string };

/** The unsigned complaint, to print and sign. */
export type ComplaintCopy = {
  state: ComplaintDownloadState;
  /** Downloaded or printed in this window: the filled action steps back. */
  got: boolean;
  /** Downloads the PDF, or prints the page where there is no case on the backend yet. */
  onGet: () => void;
  printOnly: boolean;
};

/**
 * The complaint as a file. It leads the first stage, its action filled until it has been
 * downloaded; on the upload stage it sits quietly above the slot for the signed copy.
 */
function ComplaintFileRow({ copy, lead }: { copy: ComplaintCopy; lead: boolean }) {
  const t = useTranslations();
  const { state, got, onGet, printOnly } = copy;
  const preparing = state.status === "preparing";
  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "flex items-center gap-3 rounded-xl border border-hairline",
          lead ? "bg-card p-4 shadow-raised" : "px-4 py-3",
        )}
      >
        <FileTextIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-compact font-medium">{t("complaintPdf_title")}</p>
          <p className="text-body-compact text-muted-foreground">
            {t("paperSigningStages_unsignedCopy")}
          </p>
        </div>
        <Button
          type="button"
          variant={!lead ? "ghost" : got ? "outline" : "default"}
          className={lead ? undefined : "-me-2"}
          disabled={preparing}
          onClick={onGet}
        >
          {preparing ? (
            <Spinner data-icon="inline-start" aria-hidden />
          ) : printOnly ? (
            <PrinterIcon data-icon="inline-start" aria-hidden />
          ) : (
            <DownloadIcon data-icon="inline-start" aria-hidden />
          )}
          {printOnly ? t("paperSigningStages_print") : t("paperSigningStages_download")}
        </Button>
      </div>
      {state.status === "not-connected" ? (
        <SectionNotice announce="polite" still={false}>
          {t("complaintPdf_notConnected")}
        </SectionNotice>
      ) : state.status === "failed" ? (
        <SectionNotice variant="warning" announce="polite" still={false}>
          {t("complaintPdf_couldNotLoad")}
        </SectionNotice>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── 1. Get it signed ────────────────────────── */

export function PaperSignersStage({
  confirmers,
  advocates,
  needsNumber,
  onMobile,
  conflictFor,
  advocateMobile,
  oathLink,
  copy,
  sending,
  problem,
}: {
  /** The complainant-side signatories, each confirming by OTP. */
  confirmers: PhoneConfirmer[];
  /** The advocates on record, who sign and confirm nothing. */
  advocates: { id: string; name: string; role: string }[];
  /** Rows that take their number here: they had none when the stage opened. */
  needsNumber: ReadonlySet<string>;
  onMobile: (confirmerId: string, mobile: string) => void;
  /** Another party already has this row's number, in the Complainant section's words. */
  conflictFor: (confirmerId: string) => string | undefined;
  advocateMobile?: string;
  /** This person's oath link goes out with their OTP. */
  oathLink: (person: PhoneConfirmer) => boolean;
  copy: ComplaintCopy;
  sending: boolean;
  problem: PaperProblem | null;
}) {
  const t = useTranslations();
  const count = confirmers.length + advocates.length;
  return (
    <StageColumn>
      <ComplaintFileRow copy={copy} lead />

      <Card variant="raised" size="sm" className="gap-0 py-0">
        <div className="flex items-baseline justify-between gap-4 p-4">
          <h3 className="text-body font-semibold">{t("paperSigningStages_whoSigns")}</h3>
          <span className="text-body-compact text-muted-foreground tabular-nums">
            {t("paperSigningStages_signatureCount", { count })}
          </span>
        </div>
        <ul className="border-t border-hairline px-4">
          {confirmers.map((person) => {
            const tail = tailOf(person.mobile);
            const askNumber = needsNumber.has(person.id);
            return (
              <li key={person.id} className="flex flex-col gap-3 border-b border-hairline py-3">
                <SignerName
                  name={person.name}
                  detail={
                    askNumber || !tail ? (
                      person.role
                    ) : (
                      <>
                        {/* On a phone the delivery takes its own line, whole: wrapped
                            after the role, the masked number was left alone below. */}
                        {person.role.startsWith(person.name) ? null : (
                          <>
                            {person.role}
                            <span className="hidden sm:inline"> · </span>
                          </>
                        )}
                        <span className="block whitespace-nowrap sm:inline">
                          {oathLink(person)
                            ? t("paperSigningStages_otpAndOathLinkTo")
                            : t("paperSigningStages_otpTo")}{" "}
                          <span className="tabular-nums">•••• {tail}</span>
                        </span>
                      </>
                    )
                  }
                />
                {askNumber ? (
                  <MobileField
                    label={t("paperSigningStages_mobileForTheOtp")}
                    value={person.mobile}
                    onChange={(value) => onMobile(person.id, value)}
                    advocateMobile={advocateMobile}
                    conflict={conflictFor(person.id)}
                  />
                ) : null}
              </li>
            );
          })}
          {advocates.map((a) => (
            <li key={a.id} className="border-b border-hairline py-3 last:border-b-0">
              <SignerName name={a.name} detail={a.role} />
            </li>
          ))}
        </ul>
      </Card>

      {sending ? (
        <p
          role="status"
          className="flex items-center gap-3 text-body-compact text-muted-foreground"
        >
          <Spinner className="size-5" />
          {confirmers.some(oathLink)
            ? t("paperSigningStages_sendingTheOtpAndOathLink")
            : t("paperSigningStages_sendingTheOtp")}
        </p>
      ) : problem ? (
        <ProblemNotice problem={problem} notConnected={t("paperSigningStages_otpNotConnected")} />
      ) : null}
    </StageColumn>
  );
}

function SignerName({ name, detail }: { name: string; detail: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-body-compact font-semibold text-foreground">{name}</p>
      <p className="text-body-compact text-muted-foreground">{detail}</p>
    </div>
  );
}

function ProblemNotice({ problem, notConnected }: { problem: PaperProblem; notConnected: string }) {
  return problem.kind === "not-connected" ? (
    <SectionNotice announce="polite" still={false}>
      {notConnected}
    </SectionNotice>
  ) : (
    <SectionNotice variant="warning" announce="polite" still={false}>
      {problem.message}
    </SectionNotice>
  );
}

/* ───────────────────────────── 2. Upload and confirm ───────────────────── */

/** Where one person's OTP stands, beyond what the draft already says (confirmed or not). */
export type OtpCheck =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "wrong" }
  | { status: "problem"; problem: PaperProblem };

export type OtpRow = {
  person: PhoneConfirmer;
  otp: string;
  check: OtpCheck;
  confirmed: boolean;
  /** Recorded already, on the person's own device, from the link sent with the OTP. */
  oathRecorded: boolean;
  resent: boolean;
};

export function PaperUploadStage({
  file,
  uploadError,
  onChoose,
  copy,
  withOath,
  rows,
  onOtp,
  onResend,
}: {
  file: StoredFileRef | null;
  uploadError: string | null;
  onChoose: () => void;
  copy: ComplaintCopy;
  /** Oath links went out with the OTPs. */
  withOath: boolean;
  rows: OtpRow[];
  onOtp: (person: PhoneConfirmer, value: string) => void;
  onResend: (person: PhoneConfirmer) => void;
}) {
  const t = useTranslations();
  const [first] = rows;
  return (
    <StageColumn>
      {first ? (
        <SectionNotice>
          {withOath
            ? rows.length === 1
              ? t("paperSigningStages_otpAndOathLinkSentToOne", { name: first.person.name })
              : t("paperSigningStages_otpAndOathLinkSentToEach", { count: rows.length })
            : rows.length === 1
              ? t("paperSigningStages_otpSentToOne", { name: first.person.name })
              : t("paperSigningStages_otpSentToEach", { count: rows.length })}
        </SectionNotice>
      ) : null}

      <div className="flex flex-col gap-2">
        <ComplaintFileRow copy={copy} lead={false} />
        {file ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline bg-card p-4 shadow-raised">
            <FileTextIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-compact font-medium">{file.name}</p>
              <p className="text-body-compact text-muted-foreground tabular-nums">
                {file.ext}
                {formatBytes(file.size) ? ` · ${formatBytes(file.size)}` : ""}
              </p>
            </div>
            <Button type="button" variant="ghost" onClick={onChoose}>
              {t("paperSigningStages_replace")}
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onChoose}
            className="flex w-full flex-col items-center gap-3 rounded-xl border border-dashed border-input bg-card p-6 text-center outline-none transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <UploadIcon className="size-6 text-muted-foreground" aria-hidden />
            <span className="text-body-compact font-medium text-foreground">
              {t("paperSigningStages_chooseTheSignedComplaint")}
            </span>
            <span className="text-body-compact text-muted-foreground">
              {t("paperSigningStages_fileFormats")}
            </span>
          </button>
        )}
        {uploadError ? (
          <SectionNotice
            variant="destructive"
            announce="assertive"
            title={t("paperSigningStages_thatFileWasntAdded")}
          >
            {uploadError}
          </SectionNotice>
        ) : null}
      </div>

      <Card variant="raised" size="sm" className="gap-0 py-0">
        <div className="flex flex-col gap-1 p-4">
          <h3 className="text-body font-semibold">
            {rows.length === 1
              ? t("paperSigningStages_enterTheOtp")
              : t("paperSigningStages_enterEachOtp")}
          </h3>
          {IS_SANDBOX ? (
            <p className="text-body-compact text-muted-foreground">
              {t("paperSigningStages_sandboxAnySixDigits")}
            </p>
          ) : null}
        </div>
        <ul className="border-t border-hairline px-4">
          {rows.map((row) => (
            <OtpRowItem
              key={row.person.id}
              row={row}
              onOtp={(value) => onOtp(row.person, value)}
              onResend={() => onResend(row.person)}
            />
          ))}
        </ul>
      </Card>
    </StageColumn>
  );
}

/**
 * One person's OTP. It is checked as the sixth digit goes in, so there is no Confirm to
 * press; a wrong one stays in the field, marked, until it is changed or sent again.
 */
function OtpRowItem({
  row,
  onOtp,
  onResend,
}: {
  row: OtpRow;
  onOtp: (value: string) => void;
  onResend: () => void;
}) {
  const t = useTranslations();
  const { person, otp, check, confirmed, oathRecorded, resent } = row;
  const id = `paper-otp-${person.id}`;
  const errorId = `${id}-error`;
  const wrong = check.status === "wrong";

  return (
    <li className="flex flex-col gap-3 border-b border-hairline py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Label htmlFor={id} className="flex min-w-0 flex-col items-start gap-0">
          <span className="text-body-compact font-semibold text-foreground">{person.name}</span>
          <span className="text-body-compact font-normal text-muted-foreground tabular-nums">
            •••• {tailOf(person.mobile)}
            {oathRecorded ? ` · ${t("paperSigningStages_oathRecorded")}` : null}
          </span>
        </Label>
        {confirmed ? (
          <Badge variant="success">
            <CheckIcon aria-hidden />
            {t("paperSigningStages_confirmed")}
          </Badge>
        ) : check.status === "checking" ? (
          <span
            role="status"
            className="flex h-10 items-center gap-2 text-body-compact text-muted-foreground"
          >
            <Spinner className="size-4" />
            {t("paperSigningStages_checking")}
          </span>
        ) : (
          /* Beside the name, not after the boxes: at phone width the boxes fill the row,
             and a ghost button wrapped under them sat indented by its own padding. */
          <Button type="button" variant="ghost" className="-me-4" onClick={onResend}>
            {resent ? t("paperSigningStages_sentAgain") : t("paperSigningStages_resendOtp")}
          </Button>
        )}
      </div>

      {confirmed ? null : (
        <div className="flex flex-col gap-2">
          <InputOTP
            id={id}
            maxLength={6}
            value={otp}
            onChange={onOtp}
            disabled={check.status === "checking"}
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? errorId : undefined}
            containerClassName="gap-2"
          >
            <InputOTPGroup className="gap-2">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <InputOTPSlot
                  key={i}
                  index={i}
                  aria-invalid={wrong || undefined}
                  className="size-10 rounded-lg border border-input text-body font-semibold tabular-nums"
                />
              ))}
            </InputOTPGroup>
          </InputOTP>
          {wrong ? (
            <FieldError id={errorId}>{t("paperSigningStages_thatOtpIsWrong")}</FieldError>
          ) : check.status === "problem" ? (
            <ProblemNotice
              problem={check.problem}
              notConnected={t("paperSigningStages_otpNotConnected")}
            />
          ) : null}
        </div>
      )}
    </li>
  );
}
