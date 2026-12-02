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
export function useCurrentSection(sections: CmsSection[]): string | null {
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

type ContentsProps = {
  sections: CmsSection[];
  current: string | null;
};

/**
 * "On this page" beside the text from `lg` up, in the outlined side card a reading page
 * keeps in reach (the Airbnb help-article pattern). The section being read takes the
 * DS selected fill, `accent-strong`, with weight as its second cue.
 *
 * Plain `#id` links, so the list works before (and without) the script that marks the
 * current one, and every section has an address people can share.
 */
export function CmsContentsAside({ sections, current }: ContentsProps) {
  const t = useTranslations();
  return (
    <nav aria-labelledby="cms-contents-label" className="flex flex-col gap-2">
      <p id="cms-contents-label" className="px-3 text-body-compact font-semibold">
        {t("cmsContentPage_onThisPage")}
      </p>
      <ol className="flex flex-col">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={section.id === current ? "location" : undefined}
              className={cn(
                "flex min-h-10 items-center rounded-lg px-3 py-2 text-body-compact text-pretty text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                "aria-[current=location]:bg-accent-strong aria-[current=location]:font-medium aria-[current=location]:text-foreground",
                "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              )}
            >
              {section.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * The same list below `lg`, where the plate is gone: one outlined control under the
 * title, closed by default so a phone reader reaches the first paragraph, and closing
 * again after a jump.
 */
export function CmsContentsFold({ sections, current }: ContentsProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-lg border border-border p-1 lg:hidden print:hidden"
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
          <ol className="flex flex-col">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  onClick={() => setOpen(false)}
                  aria-current={section.id === current ? "location" : undefined}
                  className={cn(
                    "flex min-h-10 items-center rounded-md px-3 py-2 text-body text-pretty text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                    "aria-[current=location]:font-medium aria-[current=location]:text-foreground",
                    "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  )}
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </CollapsibleContent>
      </nav>
    </Collapsible>
  );
}
