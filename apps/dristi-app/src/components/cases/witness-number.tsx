"use client";

/**
 * Witness numbers on the Parties tab, as they stand now: orders give, change and remove
 * them (evidence-marking `EVM-17` to `EVM-21`), so the pills are client parts of an
 * otherwise server-rendered page. Mark witness is the court's, and leads to the order.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { NumberingDialog } from "@/components/cases/numbering-dialog";
import { SidePill } from "@/components/cases/side-pill";
import { useCanMarkEvidence, useHeldParties } from "@/components/cases/use-numbering-orders";
import { Identifier } from "@/components/chrome/identifier";
import { useCourt } from "@/components/court/court-provider";
import { useWitnessSeriesLabel } from "@/components/employee/order-numbering-fields";
import { useNumberingContext } from "@/components/employee/use-order-numbering";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { openingWitnessNumbers } from "@/lib/cases/numbering";
import type { WitnessSideId } from "@/lib/cases/parties";
import type { CaseRecord } from "@/lib/cases/types";
import { useCaseNumbering } from "@/lib/cases/use-case-numbering";
import { applicationOrderContext } from "@/lib/employee/application-order-draft";
import { addToCaseOrder } from "@/lib/employee/case-order";
import { numberingReason, witnessSeriesFor } from "@/lib/employee/order-numbering";

type Numbers = Readonly<Record<string, string>>;
const WitnessNumbers = React.createContext<Numbers>({});

export function WitnessNumbersProvider({
  caseId,
  people,
  children,
}: {
  caseId: string;
  /** Who can hold a number, with the one the record opens with. */
  people: readonly { id: string; side: string; numberIndex?: number }[];
  children: React.ReactNode;
}) {
  const { court } = useCourt();
  const state = useCaseNumbering(caseId);
  const opening = React.useMemo(() => openingWitnessNumbers(court, people), [court, people]);
  return (
    <WitnessNumbers.Provider value={state.status === "ready" ? state.numbering.witnesses : opening}>
      {children}
    </WitnessNumbers.Provider>
  );
}

function Number({ value }: { value: string }) {
  const t = useTranslations();
  return <Identifier value={value} label={t("caseParticipants_witnessNumber")} copyable={false} />;
}

/** " · PW1" after a litigant's side, once they have a number (PTY-53). */
export function LitigantNumber({ id }: { id: string }) {
  const number = React.useContext(WitnessNumbers)[id];
  return number ? (
    <>
      {" · "}
      <Number value={number} />
    </>
  ) : null;
}

/** A witness's pill in the list, or that no order has numbered them yet (PTY-40). */
export function WitnessListNumber({ id, side }: { id: string; side: WitnessSideId }) {
  const t = useTranslations();
  const number = React.useContext(WitnessNumbers)[id];
  return number ? (
    <SidePill side={side}>
      <Number value={number} />
    </SidePill>
  ) : (
    <span className="text-caption text-muted-foreground">
      {t("caseParticipants_witnessNoNumber")}
    </span>
  );
}

export function WitnessNumberBadge({ id }: { id: string }) {
  const number = React.useContext(WitnessNumbers)[id];
  return number ? (
    <Badge variant="secondary" className="shrink-0">
      <Number value={number} />
    </Badge>
  ) : null;
}

export function WitnessNumberText({ id }: { id: string }) {
  const t = useTranslations();
  const number = React.useContext(WitnessNumbers)[id];
  return number ? <Number value={number} /> : t("caseParticipants_witnessNumberNotGiven");
}

/** Mark witness, for someone without a number; the order's own page while one is giving it. */
export function MarkWitnessAction({
  record,
  id,
  name,
}: {
  record: CaseRecord;
  id: string;
  name: string;
}) {
  const t = useTranslations();
  const numbered = Boolean(React.useContext(WitnessNumbers)[id]);
  const canMark = useCanMarkEvidence(record);
  const orderFor = useHeldParties(canMark ? record.id : undefined);
  const [marking, setMarking] = React.useState(false);
  if (!canMark) return null;
  const orderHref = orderFor(id);
  if (orderHref) {
    return (
      <Button asChild variant="outline" size="sm" className="shrink-0 pointer-coarse:h-10">
        <Link href={orderHref}>{t("casesCaseFile_openTheOrder")}</Link>
      </Button>
    );
  }
  if (numbered) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0 pointer-coarse:h-10"
        onClick={() => setMarking(true)}
      >
        {t("witnessNumber_markWitness")}
      </Button>
      {marking ? (
        <MarkWitness record={record} id={id} name={name} onClose={() => setMarking(false)} />
      ) : null}
    </>
  );
}

function MarkWitness({
  record,
  id,
  name,
  onClose,
}: {
  record: CaseRecord;
  id: string;
  name: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const context = useNumberingContext({ caseId: record.id, record });
  const witnessSeriesLabel = useWitnessSeriesLabel();
  const reason = numberingReason("mark-witness", context);
  return (
    <NumberingDialog
      title={t("witnessNumber_markWitness")}
      description={name}
      legend={t("witnessNumber_series")}
      missing={t("witnessNumber_chooseTheSeries")}
      options={witnessSeriesFor(context).map((sequence) => ({
        id: sequence,
        label: witnessSeriesLabel(sequence),
      }))}
      unavailable={reason ? t(reason) : undefined}
      onClose={onClose}
      onContinue={(sequence) =>
        router.push(
          addToCaseOrder(
            record,
            "mark-witness",
            { party: id, sequence },
            { ...applicationOrderContext(record, record.nextHearing?.on), numbering: context },
          ),
        )
      }
    />
  );
}
