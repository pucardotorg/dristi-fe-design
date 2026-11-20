"use client";

import { useEffect, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { CmsSection } from "@/lib/cms/types";
import { cn } from "@/lib/utils";

/**
 * How far down the screen a heading has to pass to count as the section being read: a
 * third of the way, where the eye sits once a heading has scrolled into view. A fixed
 * line near the top kept marking the previous section after its heading had gone.
 */
const READING_LINE = 1 / 3;

/**
 * The section being read: the last heading that has scrolled above the reading line, or
 * the last section once the page is scrolled to its end (a short final section never
 * reaches the line otherwise).
 */
function useCurrentSection(sections: CmsSection[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    if (sections.length === 0) return;
    let frame = 0;

    function measure() {
      frame = 0;
      const atEnd =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let next: string | null = null;
      for (const section of sections) {
        const heading = document.getElementById(section.id);
        if (heading && heading.getBoundingClientRect().top <= window.innerHeight * READING_LINE)
          next = section.id;
      }
      setCurrent(atEnd ? sections[sections.length - 1].id : next);
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(measure);
    }

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [sections]);

  return current;
}

type SectionLinksProps = {
  sections: CmsSection[];
  current: string | null;
  onFollow?: () => void;
};

/**
 * Plain `#id` links, so the list works before (and without) the script that marks the
 * current one, and every section has an address people can share.
 */
function SectionLinks({ sections, current, onFollow }: SectionLinksProps) {
  return (
    <ol className="flex flex-col">
      {sections.map((section) => {
        const isCurrent = section.id === current;
        return (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              onClick={onFollow}
              aria-current={isCurrent ? "location" : undefined}
              className={cn(
                "flex min-h-10 items-center rounded-lg px-3 py-2 text-body-compact text-pretty transition-colors",
                "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                isCurrent
                  ? "bg-accent-strong font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {section.title}
            </a>
          </li>
        );
      })}
    </ol>
  );
}

type CmsContentsProps = {
  sections: CmsSection[];
  className?: string;
};

/**
 * "On this page" for a long CMS page. From `lg` up it is a rail that stays beside the
 * text as it scrolls and marks the section being read; below that it folds into one
 * control above the text, so a phone reader reaches the first paragraph without
 * scrolling past a list.
 */
export function CmsContents({ sections, className }: CmsContentsProps) {
  const t = useTranslations();
  const current = useCurrentSection(sections);
  const [open, setOpen] = useState(false);

  return (
    <div className={cn("print:hidden", className)}>
      <nav
        aria-labelledby="cms-contents-label"
        // Scrolls on its own when taller than the screen (long pages, 200% text): the
        // bottom padding lifts the last link clear of the `top-8` offset, and the side
        // padding keeps focus rings from being clipped by the scroll box.
        className="hidden lg:sticky lg:top-8 lg:-mx-1 lg:flex lg:max-h-screen lg:flex-col lg:gap-2 lg:overflow-y-auto lg:px-1 lg:pb-8"
      >
        <p id="cms-contents-label" className="px-3 text-body-compact font-semibold">
          {t("cmsContentPage_onThisPage")}
        </p>
        <SectionLinks sections={sections} current={current} />
      </nav>

      {/* One bordered control, open or shut, so the list never floats loose on the page. */}
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        className="rounded-lg border border-border bg-card p-1 lg:hidden"
      >
        <nav aria-label={t("cmsContentPage_onThisPage")}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between px-3">
              {t("cmsContentPage_onThisPage")}
              <ChevronDownIcon
                aria-hidden
                className={cn("transition-transform", open && "rotate-180")}
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-1 border-t border-hairline pt-1">
            <SectionLinks sections={sections} current={current} onFollow={() => setOpen(false)} />
          </CollapsibleContent>
        </nav>
      </Collapsible>
    </div>
  );
}
