"use client";

import { useTranslations } from "next-intl";

import type { FieldRuleIssue } from "./field-rules";

/** The words under a field for a refused value (`field-rules.ts`), in the person's language. */
export function useFieldRuleError(): (issue: FieldRuleIssue | undefined) => string | undefined {
  const t = useTranslations();
  return (issue) => {
    switch (issue) {
      case "name":
        return t("fieldRules_name");
      case "place":
        return t("fieldRules_place");
      case "street":
        return t("fieldRules_street");
      case "email":
        return t("fieldRules_email");
      default:
        return undefined;
    }
  };
}
