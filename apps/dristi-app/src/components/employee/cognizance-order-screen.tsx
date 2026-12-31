"use client";

import { CaseHistoryList } from "@/components/employee/grouped-case-history";
import { cognizanceHistory } from "@/lib/employee/grouped-case-history";
import * as React from "react";
import Link from "next/link";
import { FileQuestionIcon } from "lucide-react";

import { ARRIVAL } from "@/components/chrome/motion";
import { useCourt, useCourtText } from "@/components/court/court-provider";
import { markCognizanceTab } from "@/components/employee/cognizance-return";
import { COGNIZANCE_PATH } from "@/components/employee/cognizance-table";
import { OrderDoorScreen, type OrderDoor } from "@/components/employee/order-door-screen";
import { markArrival, useArrival } from "@/components/employee/use-arrival";
import { useCourtToday } from "@/components/employee/use-court-today";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  cognizanceCaseById,
  cognizanceCaseRecord,
  primaryActFor,
  tabFor,
  type CognizanceAct,
  type CognizanceCase,
} from "@/lib/employee/cognizance";
import { cognizanceComposition, cognizanceOrderOutcome } from "@/lib/employee/cognizance-order";
import { localizeDeep } from "@/lib/court/localize";
import { CURRENT_STAFF } from "@/lib/employee/content";
import { formatOrderDate } from "@/lib/employee/hearings";
import { composerContextFor } from "@/lib/employee/order-context";
import { EMPTY_ORDER_DRAFT } from "@/lib/employee/order-draft";
import {
  subjectCauseTitle,
  subjectFacts,
  subjectReturn,
  type OrderSubject,
} from "@/lib/employee/order-subject";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { translateText } from "@/i18n/translate-text";

/**
 * The order one cognizance act draws up — the composer's **outside-a-hearing** door
 * (`ORD-06`–`ORD-08`): the same screen as a hearing's order, without Attendance and Next
 * hearing. The act's own order items arrive loaded (`cognizance-order.ts`), all removable, and the next
 * date is the *Scheduling of hearing date* item's to set.
 *
 * Version A, B or C by the Court settings toggle, as on a hearing (`order-door-screen.tsx`).
 */
export function CognizanceOrderScreen({
  caseId,
  act,
}: {
  caseId: string;
  /** `null` when the URL named no act, or one that is not an act. */
  act: CognizanceAct | null;
}) {
  const arrival = useArrival();
  const { court } = useCourt();
  /* The complaint as this court names it (`lib/court/localize.ts`). */
  const matter = localizeDeep(cognizanceCaseById(caseId), court);

  if (!matter) return <OrderMissing />;

  /* No act in the URL means the one this complaint's tab offers. */
  const chosen = act ?? primaryActFor(matter, court);

  return (
    <div className={cn("min-w-0", arrival && ARRIVAL[arrival])}>
      <CognizanceOrder key={`${matter.id}:${chosen}`} matter={matter} act={chosen} />
    </div>
  );
}

function CognizanceOrder({ matter, act }: { matter: CognizanceCase; act: CognizanceAct }) {
  const door = useCognizanceOrderDoor(matter, act);
  return <OrderDoorScreen door={door} />;
}

/**
 * A cognizance act's door: the act's order items loaded, every one removable
 * (`cognizanceComposition`), the act's outcome under the title, and the way back to the
 * complaint.
 */
export function useCognizanceOrderDoor(matter: CognizanceCase, act: CognizanceAct): OrderDoor {
  const t = useTranslations();
  const today = useCourtToday();
  const courtText = useCourtText();
  const { court } = useCourt();
  const subject: OrderSubject = { kind: "cognizance", matter, act };
  const back = subjectReturn(subject);
  const context = React.useMemo(
    () => composerContextFor({ ...matter, stage: "cognizance" }),
    [matter],
  );
  const composition = React.useMemo(
    () => cognizanceComposition(matter, act, context),
    [matter, act, context],
  );
  const caseRecord = React.useMemo(() => cognizanceCaseRecord(matter, today), [matter, today]);
  const initial = React.useMemo(
    () => ({ ...EMPTY_ORDER_DRAFT, blocks: composition.blocks }),
    [composition],
  );

  return {
    draftKey: cognizanceDraftKey(matter, act),
    origin: "Cognizance",
    initial,
    /* Every item the act loads can be removed, the act's own included (owner, 2026-10-13). */
    fixedIds: [],
    heading: subjectCauseTitle(subject),
    facts: subjectFacts(subject),
    courtLine: courtText(t("cognizanceOrderScreen_beforeTheCourt", { court: CURRENT_STAFF.court })),
    subLine: `${matter.caseNumber} · ${subjectCauseTitle(subject)} · ${formatOrderDate(today)}`,
    notice: (
      <p className="text-body-compact text-muted-foreground">
        {cognizanceOrderOutcome(matter, act)}
      </p>
    ),
    navAction: (
      <Button asChild variant="outline" className="w-full shrink-0 sm:w-fit">
        <Link
          href={back.href}
          onClick={() => {
            markArrival("back");
            markCognizanceTab(tabFor(matter, court));
          }}
        >
          {translateText(t, back.label)}
        </Link>
      </Button>
    ),
    context,
    today,
    document: {
      caseNumber: matter.caseNumber,
      matter: subjectCauseTitle(subject),
    },
    caseRecord,
    /* Its filing, so the Case history tab is there here too (owner, 2026-10-23). */
    history: <CaseHistoryList rows={cognizanceHistory(matter, today)} />,
  };
}

/** The draft store's key for a complaint's order — one per act. */
export function cognizanceDraftKey(matter: CognizanceCase, act: CognizanceAct) {
  return `cognizance:${matter.id}:${act}`;
}

export function OrderMissing() {
  const t = useTranslations();
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-8 p-6 md:p-8">
      <Empty className="border-0 p-0">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileQuestionIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle className="text-title-s font-semibold">
            {t("cognizanceOrderScreen_thisComplaintIsNotWaitingFor")}
          </EmptyTitle>
          <EmptyDescription className="text-body">
            {t("cognizanceOrderScreen_anOrderIsDrawnUpFrom")}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link href={COGNIZANCE_PATH}>{t("cognizanceOrderScreen_backToTakeCognizance")}</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
