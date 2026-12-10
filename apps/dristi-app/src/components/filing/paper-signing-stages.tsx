"use client";

/**
 * **Paper signing, as two stages of the signing window** (owner, 2026-12-09; brief
 * `docs/design/proposals/paper-signing-otp.md`).
 *
 * `PaperSignersStage` — the complaint to print and have every party sign, and the
 *   complainants who will confirm it by OTP, with the oath link (`OTH-3`) where due.
 *   Advocates sign the paper too but are not listed: they are added by bar ID, so they
 *   have no number to prove (product, 2026-12-10). A complainant with no number on file
 *   gets one here. Nothing is sent from this stage.
 * `PaperUploadStage` — the signed copy, then each complainant's OTP, sent from their row
 *   when the filer is ready to type it. An OTP confirms the signature on one copy: the
 *   rows wait for a copy, and replacing or removing it voids them (the host asks first
 *   when any OTP is in play).
 *
 * A simple window drawn simply (owner, 2026-12-10): two plain sections a stage, rows in a
 * hairline frame on the dialog's own surface, one line of copy a section.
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
import { PANEL_CLASS } from "@/components/shell/panel";
import { StageColumn } from "@/components/filing/sign-stages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { toNationalMobile } from "@/lib/auth/mobile";
import { formatBytes } from "@/lib/filing/files";
import type { ComplaintDownloadState } from "@/lib/filing/use-complaint-download";
import type { PhoneConfirmer, StoredFileRef } from "@/lib/filing/types";
import { cn } from "@/lib/utils";

/**
 * A number as the product writes it elsewhere (`+91 9847012233`). Shown whole: the filer
 * is checking that each OTP goes to the right phone (owner, 2026-12-10).
 */
function displayMobile(mobile: string): string {
  const national = toNationalMobile(mobile);
  return national ? `+91 ${national}` : "";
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
 * The upload stage's way back to the unsigned copy, for anyone who skipped the first
 * stage: at the end of the section's heading row, so the line under the upload is free
 * for what went wrong (owner, 2026-12-10).
 */
function ComplaintDownloadLink({ copy }: { copy: ComplaintCopy }) {
  const t = useTranslations();
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto shrink-0 px-0 py-0 text-body-compact"
      disabled={copy.state.status === "preparing"}
      onClick={copy.onGet}
      aria-label={
        copy.printOnly
          ? t("paperSigningStages_printOrSaveAsPdf")
          : t("paperSigningStages_downloadTheUnsignedComplaint")
      }
    >
      <DownloadIcons copy={copy} />
      {copy.printOnly
        ? t("paperSigningStages_printOrSaveAsPdf")
        : t("paperSigningStages_unsignedCopy")}
    </Button>
  );
}

/** A section of a paper stage: a heading, what it asks in one line, then its content. */
function PaperSection({
  title,
  line,
  aside,
  stackAside = false,
  children,
}: {
  title: string;
  line: React.ReactNode;
  /** The section's own action, beside its heading on both screens. */
  aside?: React.ReactNode;
  /** A button, not a link: at phone width it goes under the text, full width. */
  stackAside?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div
        className={cn(
          "flex gap-x-4 gap-y-3",
          stackAside
            ? "flex-col sm:flex-row sm:items-center sm:justify-between"
            : "items-center justify-between",
        )}
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-body font-semibold">{title}</h3>
          {typeof line === "string" ? (
            <p className="text-body-compact text-muted-foreground">{line}</p>
          ) : (
            line
          )}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * The window's body is the warm canvas, so what the filer acts on sits on it as a white
 * panel (the product's lifted-panel recipe), not as an outline on beige.
 */
const PANEL = cn("rounded-xl border bg-card", PANEL_CLASS);
const ROW_LIST = cn(PANEL, "divide-y divide-hairline");
/** Between a stage's two sections; the upload's message line sits inside this space. */
const SECTION_GAP = "gap-10";

/* ───────────────────────────── 1. Print and sign ───────────────────────── */

/**
 * Two things only: get the complaint signed by everyone, and know who will confirm it by
 * OTP. Every party signs the paper, so nobody is listed for signing; the list is the
 * complainants, the only ones the OTP asks anything of (product, 2026-12-10).
 */
export function PaperSignersStage({
  trail,
  confirmers,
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
  /** The complainant side: each confirms by OTP, and takes the oath where due. */
  confirmers: PhoneConfirmer[];
  /** This row is the person at the keyboard. */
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
  const problem = useDownloadProblem(copy);
  return (
    <StageColumn>
      {trail}
      <div className={cn("flex flex-col pt-2", SECTION_GAP)}>
        <PaperSection
          title={t("paperSigningStages_printTheComplaint")}
          line={
            <div aria-live="polite">
              {problem ? (
                <MessageLine tone="error" className="min-h-0">
                  {problem}
                </MessageLine>
              ) : (
                <p className="text-body-compact text-muted-foreground">
                  {t("paperSigningStages_everyPartySignsByHand")}
                </p>
              )}
            </div>
          }
          stackAside
          aside={
            <Button
              type="button"
              variant="outline"
              className="shrink-0 max-sm:w-full"
              disabled={copy.state.status === "preparing"}
              onClick={copy.onGet}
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
          }
        />

        <PaperSection
          title={t("paperSigningStages_complainantsConfirmByOtp")}
          line={
            confirmers.some(oathLink)
              ? t("paperSigningStages_afterUploadOtpAndOath")
              : t("paperSigningStages_afterUploadOtp")
          }
        >
          <ul className={ROW_LIST}>
            {confirmers.map((person) => {
              const askNumber = needsNumber.has(person.id);
              return (
                <li key={person.id} className="flex flex-col gap-3 px-4 py-3">
                  <PersonName
                    person={person}
                    you={isYou(person.id)}
                    mobile={askNumber ? "" : person.mobile}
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
          </ul>
        </PaperSection>
      </div>
    </StageColumn>
  );
}

/** Whom a confirmer signs for, when it is not themselves; nothing for a complainant in person. */
function actsForText(t: ReturnType<typeof useTranslations>, person: PhoneConfirmer): string | null {
  if (!person.actsFor) return null;
  return person.actsFor.capacity === "poa"
    ? t("paperSigningStages_poaHolderFor", { name: person.actsFor.name })
    : t("paperSigningStages_signsFor", { name: person.actsFor.name });
}

/**
 * A confirmer's name, "You" on the filer's own row, and one line under it: whom they sign
 * for, their number, then whatever the row adds. The same two lines on both screens, so a
 * person reads the same wherever they appear.
 */
function PersonName({
  person,
  you,
  mobile,
  extra,
}: {
  person: PhoneConfirmer;
  you: boolean;
  /** Left out while the row is asking for it. */
  mobile: string;
  extra?: React.ReactNode;
}) {
  const t = useTranslations();
  const facts = [actsForText(t, person), displayMobile(mobile)].filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="text-body-compact font-semibold text-foreground">
        {person.name}
        {you ? (
          <span className="ps-2 font-medium text-muted-foreground">
            {t("paperSigningStages_you")}
          </span>
        ) : null}
      </p>
      {facts || extra ? (
        <p className="text-body-compact text-muted-foreground tabular-nums">
          {facts}
          {extra}
        </p>
      ) : null}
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
  /** The person at the keyboard. */
  you: boolean;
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
  onReplace,
  onRemove,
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
  /** Pick the first copy. */
  onChoose: () => void;
  /** Swap or take away the attached copy; the host asks first when OTPs are in play. */
  onReplace: () => void;
  onRemove: () => void;
  copy: ComplaintCopy;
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
  const downloadProblem = useDownloadProblem(copy);
  /* The line under the upload: what went wrong, in a place kept for it, so nothing
     moves when it appears (owner, 2026-12-10). */
  const problem = file ? (uploadError ?? downloadProblem) : (fileError ?? downloadProblem);
  return (
    <StageColumn>
      {trail}
      <div className="flex flex-col pt-2">
        <PaperSection
          title={t("paperSigningStages_signedComplaint")}
          line={t("paperSigningStages_fileFormats")}
          aside={<ComplaintDownloadLink copy={copy} />}
        >
          <StatusFieldControl attempt={fileRefused ? refusal.attempt : 0}>
            {file ? (
              <div className={cn(PANEL, "flex items-center gap-3 py-2 ps-4 pe-2")}>
                <FileTextIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-compact font-medium">{file.name}</p>
                  <p className="text-body-compact text-muted-foreground tabular-nums">
                    {`${file.ext}${formatBytes(file.size) ? ` · ${formatBytes(file.size)}` : ""}`}
                  </p>
                </div>
                <div className="flex shrink-0">
                  <Button type="button" variant="ghost" onClick={onReplace}>
                    {t("paperSigningStages_replace")}
                  </Button>
                  <Button type="button" variant="ghost" onClick={onRemove}>
                    {t("paperSigningStages_remove")}
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={onChoose}
                data-invalid={fileError ? true : undefined}
                aria-describedby={fileError ? "paper-file-line" : undefined}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-input bg-card px-4 py-4.5 text-center outline-none transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20"
              >
                <UploadIcon className="size-5 text-muted-foreground" aria-hidden />
                <span className="text-body-compact font-medium text-foreground">
                  {t("paperSigningStages_selectTheSignedComplaint")}
                </span>
              </button>
            )}
          </StatusFieldControl>
        </PaperSection>
        <div className="mt-1.5 min-h-6" aria-live="polite">
          {problem ? (
            <MessageLine
              id="paper-file-line"
              tone="error"
              attempt={fileRefused ? refusal.attempt : undefined}
            >
              {problem}
            </MessageLine>
          ) : null}
        </div>

        <div className="mt-2.5">
          <PaperSection
            title={t("paperSigningStages_confirmByOtp")}
            line={
              file
                ? t("paperSigningStages_enterTheOtpSent")
                : t("paperSigningStages_uploadFirstThenSend")
            }
          >
            <ul className={ROW_LIST}>
              {rows.map((row) => (
                <OtpRowItem
                  key={row.person.id}
                  row={row}
                  locked={!file}
                  onSend={() => onSend(row.person)}
                  onOtp={(value) => onOtp(row.person, value)}
                  missing={refusal.rows.has(row.person.id) && !row.confirmed && !!file}
                  attempt={refusal.refused === row.person.id ? refusal.attempt : undefined}
                />
              ))}
            </ul>
          </PaperSection>
        </div>
      </div>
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
  const { person, you, otp, check, send, confirmed, confirmedAt, withOath, oathRecorded } = row;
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

  /* Before the OTP goes out the row is a name, a number and Send: no line to read. From
     the send on, one line under the digits says where it stands, and swaps its words in
     place when something goes wrong. */
  const line: { tone: "muted" | "error"; text: string } = confirmed
    ? { tone: "muted", text: t("paperSigningStages_confirmedAt", { time: confirmedTime }) }
    : wrong
      ? { tone: "error", text: t("paperSigningStages_otpIncorrect") }
      : check.status === "problem"
        ? check.problem.kind === "not-connected"
          ? { tone: "muted", text: t("paperSigningStages_otpNotConnected") }
          : { tone: "error", text: check.problem.message }
        : missing
          ? { tone: "error", text: t("paperSigningStages_enterTheOtpToConfirm") }
          : checking
            ? { tone: "muted", text: t("paperSigningStages_checking") }
            : {
                tone: "muted",
                text: t(
                  send.status === "sent" && send.again
                    ? withOath
                      ? "paperSigningStages_otpAndOathLinkSentAgainAt"
                      : "paperSigningStages_sentAgainAt"
                    : withOath
                      ? "paperSigningStages_otpAndOathLinkSentAt"
                      : "paperSigningStages_sentAt",
                  { time: sentAt },
                ),
              };
  /* Refused before sending: the number line says so, beside the button that shook. */
  const notSent = missing && !sent;

  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor={sent ? id : undefined} className="min-w-0 font-normal">
          <PersonName
            person={person}
            you={you}
            mobile={person.mobile}
            extra={
              <>
                {oathRecorded ? ` · ${t("paperSigningStages_oathRecorded")}` : null}
                {notSent ? (
                  <span id={lineId} className="text-destructive-ink">
                    {` · ${t("paperSigningStages_notSent")}`}
                  </span>
                ) : null}
              </>
            }
          />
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
        ) : locked ? null : (
          /* No copy yet: no disabled button in every row, the section's line says why. */
          <StatusFieldControl attempt={attempt ?? 0}>
            <Button
              type="button"
              variant="outline"
              disabled={sending}
              onClick={onSend}
              aria-invalid={notSent || undefined}
              aria-describedby={notSent ? lineId : undefined}
            >
              {sending ? <Spinner data-icon="inline-start" aria-hidden /> : null}
              {t("paperSigningStages_sendOtp")}
            </Button>
          </StatusFieldControl>
        )}
      </div>

      {/* Once sent, the digits and their line stay, locked when confirmed: the rows
          below never jump as one confirms. Reopened, a confirmed row has no digits. */}
      {sent && !(confirmed && otp.length === 0) ? (
        <div className="flex flex-col gap-2">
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
          <div aria-live="polite">
            <MessageLine id={lineId} tone={line.tone} attempt={attempt}>
              {line.text}
            </MessageLine>
          </div>
        </div>
      ) : null}
    </li>
  );
}
