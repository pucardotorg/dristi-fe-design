"use client";

/**
 * **Paper signing, as two stages of the signing window** (owner, 2026-12-09; brief
 * `docs/design/proposals/paper-signing-otp.md`).
 *
 * `PaperSignersStage` — the complaint PDF to download and print, then who signs it,
 *   grouped by what each kind does: complainants (or their PoA holder or authorised
 *   representative) confirm by OTP after the upload (`SIG-05`), advocates sign only. The
 *   rule is said once per group, so the rows read the same for one person or six. A
 *   complainant with no number on file gets one here, in the row. Nothing is sent from
 *   this stage.
 * `PaperUploadStage` — the signed copy coming back, then each complainant's OTP, sent
 *   from their row when the filer is ready to type it (`SIG-05`). An OTP confirms the
 *   signature on one copy: the rows wait for a copy, and replacing it clears them, asked
 *   in the card first (owner, 2026-12-10). The oath is not taken here: where the state has
 *   one, its link goes out with the OTP (`OTH-3`).
 *
 * Every message takes a line that is already there, so nothing shifts when it changes;
 * the stage's one primary is the window's footer (owner, 2026-12-10).
 *
 * Both take data and callbacks only; `sign-flow-dialog.tsx` holds the state.
 */

import * as React from "react";
import {
  CheckIcon,
  CircleXIcon,
  DownloadIcon,
  FileTextIcon,
  PrinterIcon,
  UploadIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { StatusFieldControl } from "@/components/feedback";
import { MobileField } from "@/components/filing/mobile-field";
import { StageColumn } from "@/components/filing/sign-stages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
 * A one-line message that keeps its place: the hint a control always carries, swapped
 * for an error or a status when there is one, so the window never shifts under the
 * person (owner, 2026-12-10). An error drops in with the feedback kit's motion, again on
 * each new `attempt`.
 */
function MessageLine({
  id,
  tone = "muted",
  attempt,
  className,
  children,
}: {
  id?: string;
  tone?: "muted" | "error";
  attempt?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <p
      id={id}
      key={tone === "error" ? `error-${attempt ?? 0}` : "hint"}
      className={cn(
        "flex min-h-6 items-start gap-1.5 text-body-compact tabular-nums",
        tone === "error" ? "fb-drop text-destructive-ink" : "text-muted-foreground",
        className,
      )}
    >
      {tone === "error" ? (
        <CircleXIcon className="mt-1 size-3.5 shrink-0" strokeWidth={2.4} aria-hidden />
      ) : null}
      <span>{children}</span>
    </p>
  );
}

/** What went wrong getting the complaint, in the line under its action. */
function useDownloadProblem(copy: ComplaintCopy): string | null {
  const t = useTranslations();
  if (copy.state.status === "not-connected") return t("paperSigningStages_downloadNotConnected");
  if (copy.state.status === "failed") return t("paperSigningStages_downloadFailed");
  return null;
}

function DownloadIcons({ copy }: { copy: ComplaintCopy }) {
  return copy.state.status === "preparing" ? (
    <Spinner data-icon="inline-start" aria-hidden />
  ) : copy.printOnly ? (
    <PrinterIcon data-icon="inline-start" aria-hidden />
  ) : (
    <DownloadIcon data-icon="inline-start" aria-hidden />
  );
}

/**
 * The first stage's lead: the action that gets the complaint, never drawn as a file (a
 * file row read as a copy already uploaded, owner 2026-12-10). Outline, so the footer's
 * Continue stays the stage's one primary; a tick once it has been used. The line under it
 * says what to do with the copy, or what went wrong getting it.
 */
function ComplaintDownload({ copy }: { copy: ComplaintCopy }) {
  const t = useTranslations();
  const problem = useDownloadProblem(copy);
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        disabled={copy.state.status === "preparing"}
        onClick={copy.onGet}
        aria-describedby="paper-copy-line"
      >
        {copy.got && copy.state.status !== "preparing" ? (
          <CheckIcon data-icon="inline-start" className="text-success-ink" aria-hidden />
        ) : (
          <DownloadIcons copy={copy} />
        )}
        {copy.printOnly
          ? t("paperSigningStages_printOrSaveAsPdf")
          : t("paperSigningStages_downloadComplaintPdf")}
      </Button>
      <MessageLine
        id="paper-copy-line"
        tone={problem ? "error" : "muted"}
        className="justify-center text-center"
      >
        {problem ?? t("paperSigningStages_printAndHaveEveryoneSign")}
      </MessageLine>
    </div>
  );
}

/** The upload stage's way back to the copy, for anyone who skipped the first stage. */
function ComplaintDownloadLink({ copy }: { copy: ComplaintCopy }) {
  const t = useTranslations();
  const problem = useDownloadProblem(copy);
  return (
    <div className="flex min-h-6 flex-wrap items-center gap-x-3">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto px-0 py-0.5 text-body-compact"
        disabled={copy.state.status === "preparing"}
        onClick={copy.onGet}
      >
        <DownloadIcons copy={copy} />
        {copy.printOnly
          ? t("paperSigningStages_printOrSaveAsPdf")
          : t("paperSigningStages_downloadTheUnsignedComplaint")}
      </Button>
      {problem ? <MessageLine tone="error">{problem}</MessageLine> : null}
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
  return (
    <StageColumn>
      {trail}
      <ComplaintDownload copy={copy} />

      {/* Grouped by what each person does, said once per group: the rows carry only who
          they are, so the window reads the same for one complainant or six. */}
      <Card variant="raised" size="sm" className="gap-0 py-0">
        <SignerGroup
          title={
            confirmers.length === 1
              ? t("paperSigningStages_complainant")
              : t("paperSigningStages_complainants")
          }
          rule={
            confirmers.some(oathLink)
              ? t("paperSigningStages_complainantsRuleWithOath")
              : t("paperSigningStages_complainantsRule")
          }
        >
          {confirmers.map((person) => {
            const tail = tailOf(person.mobile);
            const askNumber = needsNumber.has(person.id);
            const actsFor = actsForText(t, person);
            return (
              <li
                key={person.id}
                className="flex flex-col gap-3 border-b border-hairline py-3 last:border-b-0"
              >
                <SignerName
                  name={person.name}
                  you={isYou(person.id)}
                  detail={
                    askNumber || !tail ? (
                      actsFor
                    ) : (
                      <>
                        {actsFor ? `${actsFor} · ` : null}
                        <span className="whitespace-nowrap tabular-nums">•••• {tail}</span>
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
        </SignerGroup>
        {advocates.length > 0 ? (
          <SignerGroup
            className="border-t border-hairline"
            title={
              advocates.length === 1
                ? t("paperSigningStages_advocate")
                : t("paperSigningStages_advocates")
            }
            rule={t("paperSigningStages_advocatesRule")}
          >
            {advocates.map((a) => (
              <li key={a.id} className="border-b border-hairline py-3 last:border-b-0">
                <SignerName name={a.name} you={isYou(a.id)} detail={a.role} />
              </li>
            ))}
          </SignerGroup>
        ) : null}
      </Card>
    </StageColumn>
  );
}

/** One kind of signatory, with what that kind does said once, above its rows. */
function SignerGroup({
  title,
  rule,
  className,
  children,
}: {
  title: string;
  rule: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex flex-col", className)}>
      <div className="flex flex-col gap-0.5 px-4 pt-4 pb-1">
        <h3 className="text-body font-semibold">{title}</h3>
        <p className="text-body-compact text-muted-foreground">{rule}</p>
      </div>
      <ul className="px-4 pb-1">{children}</ul>
    </section>
  );
}

/** Whom a confirmer signs for, when it is not themselves; nothing for a complainant in person. */
function actsForText(t: ReturnType<typeof useTranslations>, person: PhoneConfirmer): string | null {
  if (!person.actsFor) return null;
  return person.actsFor.capacity === "poa"
    ? t("paperSigningStages_poaHolderFor", { name: person.actsFor.name })
    : t("paperSigningStages_signsFor", { name: person.actsFor.name });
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
      {detail ? <p className="text-body-compact text-muted-foreground">{detail}</p> : null}
    </div>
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
  /** Confirmed on the signed copy now attached. */
  confirmed: boolean;
  /** When, for the row's line. */
  confirmedAt: string | null;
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
  confirmations,
  copy,
  rows,
  advocatesSignOnly,
  onSend,
  onOtp,
  refusal,
}: {
  /** Where this stage sits in the paper path. */
  trail: React.ReactNode;
  file: StoredFileRef | null;
  uploadError: string | null;
  onChoose: () => void;
  /** Confirmations on the attached copy, which replacing it clears: asked first. */
  confirmations: number;
  copy: ComplaintCopy;
  /** Advocates signed the copy too, and are not confirmed: said under the rows. */
  advocatesSignOnly: boolean;
  rows: OtpRow[];
  /** Send, or send again, this person's OTP (and their oath link with it). */
  onSend: (person: PhoneConfirmer) => void;
  onOtp: (person: PhoneConfirmer, value: string) => void;
  refusal: UploadRefusal;
}) {
  const t = useTranslations();
  const fileMissing = refusal.tried && !file;
  const fileRefused = refusal.refused === "file";
  /* The slot's own hint line carries what went wrong, in its place. */
  const fileError = uploadError
    ? uploadError
    : fileMissing
      ? t("paperSigningStages_uploadTheSignedComplaintToSubmit")
      : null;
  /* Replacing a copy that has confirmations on it takes them away: asked in the card
     itself, not in a second window. */
  const [askReplace, setAskReplace] = React.useState(false);
  const keepRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (askReplace) keepRef.current?.focus();
  }, [askReplace]);
  const replace = () => {
    if (confirmations > 0) setAskReplace(true);
    else onChoose();
  };
  return (
    <StageColumn>
      {trail}
      <div className="flex flex-col gap-2">
        <StatusFieldControl attempt={fileRefused ? refusal.attempt : 0}>
          {file && askReplace ? (
            <div className="flex flex-col gap-3 rounded-xl border border-hairline bg-card p-4 shadow-raised sm:flex-row sm:items-center">
              <p className="min-w-0 flex-1 text-body-compact text-foreground">
                {t("paperSigningStages_replacingCancelsConfirmations")}
              </p>
              <div className="flex gap-2">
                <Button
                  ref={keepRef}
                  type="button"
                  variant="ghost"
                  onClick={() => setAskReplace(false)}
                >
                  {t("paperSigningStages_keepThisCopy")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setAskReplace(false);
                    onChoose();
                  }}
                >
                  {t("paperSigningStages_replaceCopy")}
                </Button>
              </div>
            </div>
          ) : file ? (
            <div className="flex items-center gap-3 rounded-xl border border-hairline bg-card p-4 shadow-raised">
              <FileTextIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-compact font-medium">{file.name}</p>
                <MessageLine
                  id="paper-file-line"
                  tone={uploadError ? "error" : "muted"}
                  className="min-h-0"
                >
                  {uploadError
                    ? uploadError
                    : `${file.ext}${formatBytes(file.size) ? ` · ${formatBytes(file.size)}` : ""}`}
                </MessageLine>
              </div>
              <Button type="button" variant="ghost" className="-me-2" onClick={replace}>
                {t("paperSigningStages_replace")}
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onChoose}
              data-invalid={fileError ? true : undefined}
              aria-describedby="paper-file-line"
              className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-input bg-card px-6 py-5 text-center outline-none transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20"
            >
              <UploadIcon className="size-6 text-muted-foreground" aria-hidden />
              <span className="text-body-compact font-medium text-foreground">
                {t("paperSigningStages_selectTheSignedComplaint")}
              </span>
              <MessageLine
                id="paper-file-line"
                tone={fileError ? "error" : "muted"}
                attempt={fileRefused ? refusal.attempt : undefined}
                className="justify-center"
              >
                {fileError ?? t("paperSigningStages_fileFormats")}
              </MessageLine>
            </button>
          )}
        </StatusFieldControl>
        <ComplaintDownloadLink copy={copy} />
      </div>

      <Card variant="raised" size="sm" className="gap-0 py-0">
        <div className="flex flex-col gap-0.5 p-4">
          <h3 className="text-body font-semibold">{t("paperSigningStages_confirmByOtp")}</h3>
          <p className="text-body-compact text-muted-foreground">
            {t("paperSigningStages_confirmByOtpHint")}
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
              locked={!file}
              onSend={() => onSend(row.person)}
              onOtp={(value) => onOtp(row.person, value)}
              missing={refusal.rows.has(row.person.id) && !row.confirmed}
              attempt={refusal.refused === row.person.id ? refusal.attempt : undefined}
            />
          ))}
        </ul>
        {advocatesSignOnly ? (
          <p className="border-t border-hairline px-4 py-3 text-body-compact text-muted-foreground">
            {t("paperSigningStages_advocatesNotConfirmed")}
          </p>
        ) : null}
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
  locked,
  onSend,
  onOtp,
  missing,
  attempt,
}: {
  row: OtpRow;
  /** No signed copy yet: there is nothing to confirm, so nothing is sent. */
  locked: boolean;
  onSend: () => void;
  onOtp: (value: string) => void;
  /** Submit was pressed while this row was not confirmed. */
  missing: boolean;
  /** Set when this row is the one Submit sent the focus to. */
  attempt: number | undefined;
}) {
  const t = useTranslations();
  const { person, otp, check, send, confirmed, confirmedAt, withOath, oathRecorded } = row;
  const sentAtIso = send.status === "sent" ? send.at : null;
  const sentAt = useSentAt(sentAtIso);
  const confirmedTime = useSentAt(confirmedAt);
  /* The button that sent it is gone once it has: the boxes take the focus, ready for
     the digits being read out. */
  const otpRef = React.useRef<HTMLInputElement>(null);
  /* Only a send made while the row is on screen: coming back to the stage moves nothing. */
  const sentOnArrival = React.useRef(sentAtIso);
  React.useEffect(() => {
    if (sentAtIso && sentAtIso !== sentOnArrival.current) otpRef.current?.focus();
  }, [sentAtIso]);
  const id = `paper-otp-${person.id}`;
  const lineId = `${id}-line`;
  const sent = send.status === "sent";
  const sending = send.status === "sending";
  const checking = check.status === "checking";
  const wrong = check.status === "wrong";
  const invalid = wrong || missing;

  /* One line, always there until the row is confirmed: what has happened, or what is
     wrong. Swapping its words never moves the rows below. */
  const line: { tone: "muted" | "error"; text: string } = confirmed
    ? { tone: "muted", text: t("paperSigningStages_confirmedAt", { time: confirmedTime }) }
    : locked
      ? {
          tone: missing ? "error" : "muted",
          text: t("paperSigningStages_uploadTheCopyFirst"),
        }
      : wrong
        ? { tone: "error", text: t("paperSigningStages_otpIncorrect") }
        : check.status === "problem"
          ? check.problem.kind === "not-connected"
            ? { tone: "muted", text: t("paperSigningStages_otpNotConnected") }
            : { tone: "error", text: check.problem.message }
          : missing
            ? {
                tone: "error",
                text: sent
                  ? t("paperSigningStages_enterTheOtpToConfirm")
                  : t("paperSigningStages_sendTheOtpToConfirm"),
              }
            : checking
              ? { tone: "muted", text: t("paperSigningStages_checking") }
              : sending
                ? { tone: "muted", text: t("paperSigningStages_sending") }
                : sent
                  ? {
                      tone: "muted",
                      text: t(
                        send.again
                          ? withOath
                            ? "paperSigningStages_otpAndOathLinkSentAgainAt"
                            : "paperSigningStages_sentAgainAt"
                          : withOath
                            ? "paperSigningStages_otpAndOathLinkSentAt"
                            : "paperSigningStages_sentAt",
                        { time: sentAt },
                      ),
                    }
                  : {
                      tone: "muted",
                      text: withOath
                        ? t("paperSigningStages_otpAndOathLinkNotSent")
                        : t("paperSigningStages_otpNotSent"),
                    };

  return (
    <li className="flex flex-col gap-3 border-b border-hairline py-4 last:border-b-0">
      <div className="flex items-center justify-between gap-4">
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
        ) : sent ? (
          /* Beside the name, not after the boxes: at phone width the boxes fill the row,
             and a ghost button wrapped under them sat indented by its own padding. */
          <Button
            type="button"
            variant="ghost"
            className="-me-4"
            disabled={checking}
            onClick={onSend}
          >
            {t("paperSigningStages_resendOtp")}
          </Button>
        ) : (
          <StatusFieldControl attempt={attempt ?? 0}>
            <Button
              type="button"
              variant="outline"
              disabled={sending || locked}
              onClick={onSend}
              aria-invalid={missing || undefined}
              aria-describedby={lineId}
            >
              {sending ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {t("paperSigningStages_sendOtp")}
            </Button>
          </StatusFieldControl>
        )}
      </div>

      {/* The line stays once confirmed, and so do the digits, locked: the rows below
          never jump as one confirms. Reopened, a confirmed row has no digits to show. */}
      <div className="flex flex-col gap-2">
        {sent && !(confirmed && otp.length === 0) ? (
          <StatusFieldControl attempt={attempt ?? 0}>
            <InputOTP
              ref={otpRef}
              id={id}
              maxLength={6}
              value={otp}
              onChange={onOtp}
              disabled={checking || confirmed}
              aria-invalid={invalid || undefined}
              aria-describedby={lineId}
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
        ) : null}
        <div aria-live="polite">
          <MessageLine id={lineId} tone={line.tone} attempt={attempt}>
            {line.text}
          </MessageLine>
        </div>
      </div>
    </li>
  );
}
