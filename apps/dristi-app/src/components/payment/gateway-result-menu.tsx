"use client";

import { FlaskConicalIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { IS_SANDBOX } from "@/lib/data/source";
import { GATEWAY_ANSWERS, type GatewayAnswer } from "@/lib/payment/gateway";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const isAnswer = (value: string): value is GatewayAnswer =>
  (GATEWAY_ANSWERS as readonly string[]).includes(value);

/**
 * Sandbox only: what the gateway answers to the next Pay or status check, under the
 * flask, as the task payment window has it. Renders nothing outside the sandbox, where
 * the real gateway answers.
 */
export function GatewayResultMenu({
  value,
  onChange,
  answers = GATEWAY_ANSWERS,
  labels,
}: {
  value: GatewayAnswer;
  onChange: (value: GatewayAnswer) => void;
  /** The answers that make sense at this point; every answer by default. */
  answers?: readonly GatewayAnswer[];
  /** Words for an answer where the default would mislead (a filing check, not a payment). */
  labels?: Partial<Record<GatewayAnswer, string>>;
}) {
  const t = useTranslations();
  if (!IS_SANDBOX) return null;

  const label = (answer: GatewayAnswer) =>
    labels?.[answer] ??
    (answer === "success"
      ? t("gatewayResultMenu_paid")
      : answer === "paid-not-filed"
        ? t("gatewayResultMenu_paidNotFiledYet")
        : answer === "pending"
          ? t("gatewayResultMenu_stillConfirming")
          : answer === "failed"
            ? t("gatewayResultMenu_failed")
            : answer === "cancelled"
              ? t("gatewayResultMenu_cancelledAtTheGateway")
              : answer === "offline"
                ? t("gatewayResultMenu_noInternet")
                : answer === "unreachable"
                  ? t("gatewayResultMenu_gatewayUnreachable")
                  : t("gatewayResultMenu_refusedToStart"));

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("gatewayResultMenu_chooseTheGatewayResult")}
              className="shrink-0 text-muted-foreground"
            >
              <FlaskConicalIcon aria-hidden />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{t("gatewayResultMenu_chooseTheGatewayResult")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>{t("gatewayResultMenu_gatewayResult")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (isAnswer(next)) onChange(next);
          }}
        >
          {answers.map((answer) => (
            <DropdownMenuRadioItem key={answer} value={answer}>
              {label(answer)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
