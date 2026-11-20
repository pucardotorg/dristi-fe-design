"use client";

import { useEffect, useState } from "react";
import { ArrowUpIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

/** Shown once the reader is this many screens down: before that, the top is a flick away. */
const SCREENS_BEFORE_SHOWING = 2;

/**
 * "Back to top" for a long CMS page, as help centres do it. It appears only after the
 * reader is a couple of screens in, and moves focus to the page title, so keyboard and
 * screen-reader users land where sighted ones do.
 */
export function CmsBackToTop() {
  const t = useTranslations();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    function update() {
      setShown(window.scrollY > window.innerHeight * SCREENS_BEFORE_SHOWING);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (!shown) return null;
  return (
    <Button
      variant="outline"
      className="fixed right-4 bottom-4 z-30 bg-card shadow-overlay sm:right-6 sm:bottom-6 print:hidden"
      onClick={() => {
        window.scrollTo({ top: 0 });
        document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
      }}
    >
      <ArrowUpIcon data-icon="inline-start" aria-hidden />
      {t("cmsContentPage_backToTop")}
    </Button>
  );
}
