"use client";

/**
 * **Paper signing, as two stages of the signing window** (owner, 2026-12-09; brief
 * `docs/design/proposals/paper-signing-otp.md`).
 *
 * `PaperSignersStage` — the complaint PDF to download and print, then who signs it, and
 *   why the complainants get an OTP and the filer does not (`SIG-05`). A complainant with
 *   no number on file gets one here, in the row, because leaving the window for the
 *   Complainant section lost the upload. Nothing is sent from this stage.
 * `PaperUploadStage` — the signed copy coming back, and each complainant's OTP, sent from
 *   their row when the filer is ready to type it, read out and typed in (`SIG-05`). The
 *   oath is not taken here: where the state has one, its link goes out with the OTP and
 *   each complainant records it on their own device (`OTH-3`).
 *
 * Redesigned on 2026-12-10 (owner): the download is an action on both stages, never a
 * file row; the OTP is sent at the row, not from the first stage's footer, so it is fresh
 * when it is read out and a click-through texts nobody; Submit names what is missing.
 *
 * Both take data and callbacks only; `sign-flow-dialog.tsx` holds the state.
 */

import * as React from "react";
import { CheckIcon, DownloadIcon, FileTextIcon, PrinterIcon, UploadIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { StatusFieldControl, StatusFieldError } from "@/components/feedback";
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
 * The action that gets the complaint, never drawn as a file: a file row read as a copy
 * already uploaded (owner, 2026-12-10). It leads the first stage, filled until it has
 * been used; on the upload stage it is a link under the slot, for anyone who skipped it.
 */
function ComplaintDownload({ copy, quiet = false }: { copy: ComplaintCopy; quiet?: boolean }) {
  const t = useTranslations();
  const { state, got, onGet, printOnly } = copy;
  const preparing = state.status === "preparing";
  return (
    <div className={cn("flex flex-col gap-2", quiet && "items-start")}>
      <Button
        type="button"
        variant={quiet ? "link" : got ? "outline" : "default"}
        size={quiet ? "sm" : "lg"}
        className={quiet ? "h-auto px-0 py-1 text-body-compact" : "w-full"}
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
        {printOnly
          ? t("paperSigningStages_printTheComplaint")
          : t("paperSigningStages_downloadComplaintPdf")}
      </Button>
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
  trail,
  confirmers,
  advocates,
  isYou,
  needsNumber,
  onMobile,
  conflictFor,
  advocateMobile,
  oathLink,
  copy,
}: {
  /** Where this stage sits in the paper path. */
  trail: React.ReactNode;
  /** The complainant-side signatories, each confirming by OTP. */
  confirmers: PhoneConfirmer[];
  /** The advocates on record, who sign and confirm nothing. */
  advocates: { id: string; name: string; role: string }[];
  /** This row is the person at the keyboard (by signatory or confirmer id). */
  isYou: (id: string) => boolean;
  /** Rows that take their number here: they had none when the stage opened. */
  needsNumber: ReadonlySet<string>;
  onMobile: (confirmerId: string, mobile: string) => void;
  /** Another party already has this row's number, in the Complainant section's words. */
  conflictFor: (confirmerId: string) => string | undefined;
  advocateMobile?: string;
  /** This person's oath link goes out with their OTP. */
  oathLink: (person: PhoneConfirmer) => boolean;
  copy: ComplaintCopy;
}) {
  const t = useTranslations();
  const [onlyConfirmer] = confirmers;
  return (
    <StageColumn>
      {trail}
      <ComplaintDownload copy={copy} />

      <Card variant="raised" size="sm" className="gap-0 py-0">
        <div className="flex flex-col gap-1 p-4">
          <h3 className="text-body font-semibold">{t("paperSigningStages_whoSigns")}</h3>
          {/* Why the complainants get an OTP and the filer does not (`SIG-05`), and that
              it comes at the upload, not now. */}
          <p className="text-body-compact text-muted-foreground">
            {confirmers.length === 1 && onlyConfirmer
              ? t("paperSigningStages_otpPurposeOne", { name: onlyConfirmer.name })
              : t("paperSigningStages_otpPurposeEach")}
          </p>
        </div>
        <ul className="border-t border-hairline px-4">
          {confirmers.map((person) => {
            const tail = tailOf(person.mobile);
            const askNumber = needsNumber.has(person.id);
            return (
              <li key={person.id} className="flex flex-col gap-3 border-b border-hairline py-3">
                <SignerName
                  name={person.name}
                  you={isYou(person.id)}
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
              <SignerName name={a.name} you={isYou(a.id)} detail={a.role} />
            </li>
          ))}
        </ul>
      </Card>
    </StageColumn>
  );
}

function SignerName({
  name,
  you,
  detail,
}: {
  name: string;
  you: boolean;
  detail: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <div className="min-w-0">
      <p className="text-body-compact font-semibold text-foreground">
        {name}
        {you ? (
          <span className="ps-2 font-medium text-muted-foreground">
            {t("paperSigningStages_you")}
          </span>
        ) : null}
      </p>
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

/**
 * Whether this person's OTP has gone out from this window. It is sent from their row,
 * when the filer is ready to type it (owner, 2026-12-10): sent at the first stage, it
 * aged while the copy was scanned and uploaded.
 */
export type OtpSend =
  { status: "unsent" } | { status: "sending" } | { status: "sent"; at: string; again: boolean };

export type OtpRow = {
  person: PhoneConfirmer;
  otp: string;
  check: OtpCheck;
  send: OtpSend;
  confirmed: boolean;
  /** Their oath link goes out with the OTP. */
  withOath: boolean;
  /** Recorded already, on the person's own device, from the link sent with the OTP. */
  oathRecorded: boolean;
};

/**
 * What Submit found missing: set on a press with something missing. `refused` names the
 * first thing, which takes the focus ("file" or a confirmer's id); `rows` are the
 * confirmers it found open, each cleared when that row's OTP is sent again.
 */
export type UploadRefusal = {
  tried: boolean;
  attempt: number;
  refused: string | null;
  rows: ReadonlySet<string>;
};

export function PaperUploadStage({
  trail,
  file,
  uploadError,
  onChoose,
  copy,
  rows,
  onSend,
  onOtp,
  refusal,
}: {
  /** Where this stage sits in the paper path. */
  trail: React.ReactNode;
  file: StoredFileRef | null;
  uploadError: string | null;
  onChoose: () => void;
  copy: ComplaintCopy;
  rows: OtpRow[];
  /** Send, or send again, this person's OTP (and their oath link with it). */
  onSend: (person: PhoneConfirmer) => void;
  onOtp: (person: PhoneConfirmer, value: string) => void;
  refusal: UploadRefusal;
}) {
  const t = useTranslations();
  const [first] = rows;
  const fileMissing = refusal.tried && !file;
  const fileRefused = refusal.refused === "file";
  return (
    <StageColumn>
      {trail}
      <div className="flex flex-col gap-2">
        <StatusFieldControl attempt={fileRefused ? refusal.attempt : 0}>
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
              data-invalid={fileMissing || undefined}
              aria-describedby={fileMissing ? "paper-file-error" : undefined}
              className="flex w-full flex-col items-center gap-3 rounded-xl border border-dashed border-input bg-card p-6 text-center outline-none transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20"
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
        </StatusFieldControl>
        {fileMissing ? (
          <StatusFieldError
            attempt={fileRefused ? refusal.attempt : undefined}
            still={!fileRefused}
          >
            <span id="paper-file-error">{t("paperSigningStages_addTheSignedComplaint")}</span>
          </StatusFieldError>
        ) : null}
        {uploadError ? (
          <SectionNotice
            variant="destructive"
            announce="assertive"
            title={t("paperSigningStages_thatFileWasntAdded")}
          >
            {uploadError}
          </SectionNotice>
        ) : null}
        <ComplaintDownload copy={copy} quiet />
      </div>

      <Card variant="raised" size="sm" className="gap-0 py-0">
        <div className="flex flex-col gap-1 p-4">
          <h3 className="text-body font-semibold">
            {rows.length === 1
              ? t("paperSigningStages_confirmTheComplainant")
              : t("paperSigningStages_confirmEachComplainant")}
          </h3>
          <p className="text-body-compact text-muted-foreground">
            {rows.length === 1 && first
              ? t("paperSigningStages_anOtpConfirmsOne", { name: first.person.name })
              : t("paperSigningStages_anOtpConfirmsEach")}
          </p>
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
              onSend={() => onSend(row.person)}
              onOtp={(value) => onOtp(row.person, value)}
              missing={refusal.rows.has(row.person.id) && !row.confirmed}
              attempt={refusal.refused === row.person.id ? refusal.attempt : undefined}
            />
          ))}
        </ul>
      </Card>
    </StageColumn>
  );
}

/** The time an OTP went out, as the clock on the filer's wall says it. */
function useSentAt(at: string | null): string {
  const locale = useLocale();
  return at ? new Date(at).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }) : "";
}

/**
 * One person's OTP. It goes out from the row, then the boxes open; it is checked as the
 * sixth digit goes in, so there is no Confirm to press. A wrong one stays in the field,
 * marked, until it is changed or sent again.
 */
function OtpRowItem({
  row,
  onSend,
  onOtp,
  missing,
  attempt,
}: {
  row: OtpRow;
  onSend: () => void;
  onOtp: (value: string) => void;
  /** Submit was pressed while this row was not confirmed. */
  missing: boolean;
  /** Set when this row is the one Submit sent the focus to. */
  attempt: number | undefined;
}) {
  const t = useTranslations();
  const { person, otp, check, send, confirmed, withOath, oathRecorded } = row;
  const sentAtIso = send.status === "sent" ? send.at : null;
  const sentAt = useSentAt(sentAtIso);
  /* The button that sent it is gone once it has: the boxes take the focus, ready for
     the digits being read out. */
  const otpRef = React.useRef<HTMLInputElement>(null);
  /* Only a send made while the row is on screen: coming back to the stage moves nothing. */
  const sentOnArrival = React.useRef(sentAtIso);
  React.useEffect(() => {
    if (sentAtIso && sentAtIso !== sentOnArrival.current) otpRef.current?.focus();
  }, [sentAtIso]);
  const id = `paper-otp-${person.id}`;
  const errorId = `${id}-error`;
  const sent = send.status === "sent";
  const wrong = check.status === "wrong";
  const invalid = wrong || missing;

  const missingLine = missing ? (
    <StatusFieldError attempt={attempt} still={attempt === undefined}>
      <span id={errorId}>
        {sent ? t("paperSigningStages_enterTheOtpFirst") : t("paperSigningStages_sendTheOtpFirst")}
      </span>
    </StatusFieldError>
  ) : null;

  return (
    <li className="flex flex-col gap-3 border-b border-hairline py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Label htmlFor={sent ? id : undefined} className="flex min-w-0 flex-col items-start gap-0">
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
        ) : send.status === "sending" ? (
          <span
            role="status"
            className="flex h-10 items-center gap-2 text-body-compact text-muted-foreground"
          >
            <Spinner className="size-4" />
            {t("paperSigningStages_sending")}
          </span>
        ) : check.status === "checking" ? (
          <span
            role="status"
            className="flex h-10 items-center gap-2 text-body-compact text-muted-foreground"
          >
            <Spinner className="size-4" />
            {t("paperSigningStages_checking")}
          </span>
        ) : sent ? (
          /* Beside the name, not after the boxes: at phone width the boxes fill the row,
             and a ghost button wrapped under them sat indented by its own padding. */
          <Button type="button" variant="ghost" className="-me-4" onClick={onSend}>
            {t("paperSigningStages_resendOtp")}
          </Button>
        ) : (
          <StatusFieldControl attempt={attempt ?? 0}>
            <Button
              type="button"
              variant="outline"
              onClick={onSend}
              aria-invalid={missing || undefined}
              aria-describedby={missing ? errorId : undefined}
            >
              {t("paperSigningStages_sendOtp")}
            </Button>
          </StatusFieldControl>
        )}
      </div>

      {confirmed ? null : sent ? (
        <div className="flex flex-col gap-2">
          <StatusFieldControl attempt={attempt ?? 0}>
            <InputOTP
              ref={otpRef}
              id={id}
              maxLength={6}
              value={otp}
              onChange={onOtp}
              disabled={check.status === "checking"}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              containerClassName="gap-2"
            >
              <InputOTPGroup className="gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot
                    key={i}
                    index={i}
                    aria-invalid={invalid || undefined}
                    className="size-11 rounded-lg border border-input text-body font-semibold tabular-nums"
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </StatusFieldControl>
          {wrong ? (
            <FieldError id={errorId}>{t("paperSigningStages_thatOtpIsWrong")}</FieldError>
          ) : check.status === "problem" ? (
            <ProblemNotice
              problem={check.problem}
              notConnected={t("paperSigningStages_otpNotConnected")}
            />
          ) : missingLine ? (
            missingLine
          ) : (
            <p className="text-body-compact text-muted-foreground tabular-nums">
              {t(
                send.again
                  ? withOath
                    ? "paperSigningStages_otpAndOathLinkSentAgainAt"
                    : "paperSigningStages_sentAgainAt"
                  : withOath
                    ? "paperSigningStages_otpAndOathLinkSentAt"
                    : "paperSigningStages_sentAt",
                { time: sentAt },
              )}
            </p>
          )}
        </div>
      ) : check.status === "problem" ? (
        <ProblemNotice
          problem={check.problem}
          notConnected={t("paperSigningStages_otpNotConnected")}
        />
      ) : (
        missingLine
      )}
    </li>
  );
}
