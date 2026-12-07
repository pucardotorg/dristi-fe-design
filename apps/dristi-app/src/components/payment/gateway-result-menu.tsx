"use client";

import { FlaskConicalIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { IS_SANDBOX } from "@/lib/data/source";
import type { PaymentResult } from "@/lib/tasks/types";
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

const RESULTS: PaymentResult[] = ["success", "pending", "failed"];

const isResult = (value: string): value is PaymentResult => (RESULTS as string[]).includes(value);

/**
 * Sandbox only: what the gateway answers to the next Pay or status check, under the
 * flask, as the task payment window has it. Renders nothing outside the sandbox, where
 * the real gateway answers.
 */
export function GatewayResultMenu({
  value,
  onChange,
}: {
  value: PaymentResult;
  onChange: (value: PaymentResult) => void;
}) {
  const t = useTranslations();
  if (!IS_SANDBOX) return null;

  const label = (result: PaymentResult) =>
    result === "success"
      ? t("gatewayResultMenu_paid")
      : result === "pending"
        ? t("gatewayResultMenu_stillConfirming")
        : t("gatewayResultMenu_failed");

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
            if (isResult(next)) onChange(next);
          }}
        >
          {RESULTS.map((result) => (
            <DropdownMenuRadioItem key={result} value={result}>
              {label(result)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
