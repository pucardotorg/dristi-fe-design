"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { BrandLockup } from "@/components/brand-lockup";
import { PAGE_GROUND } from "@/components/shell/page-frame";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusLine } from "@/components/ui/status-line";
import { cmsLoadFailure, formatCmsDate } from "@/lib/cms/cms-page";
import { getCmsRepository } from "@/lib/cms/data";
import { cmsSections } from "@/lib/cms/outline";
import { CMS_PAGES } from "@/lib/cms/pages";
import type { CmsPage, CmsSlug } from "@/lib/cms/types";
import { cn } from "@/lib/utils";

import { CmsContentBody } from "./cms-content-body";
import { CmsContents } from "./cms-contents";

/** Fewer sections than this read top to bottom; a contents list would only add noise. */
const MIN_SECTIONS_FOR_CONTENTS = 3;

const FOCUS_CLASS = "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

/** One width for the header, the page and the footer, so their edges line up. */
const FRAME_CLASS = "mx-auto w-full max-w-5xl px-4 sm:px-6 md:px-8";

const PAGE_LABEL = {
  terms: "cmsContentPage_termsTitle",
  privacy: "cmsContentPage_privacyTitle",
  support: "cmsContentPage_supportTitle",
} as const satisfies Record<CmsSlug, string>;

type CmsContentPageProps = {
  slug: CmsSlug;
};

type LoadState =
  | { status: "loading" }
  | { status: "ready"; page: CmsPage }
  | { status: "not-found" }
  | { status: "failed" };

/**
 * A public page whose words come from the CMS (terms, privacy, support). People read it
 * before signing in, so it stands outside the app shell: the brand leads home, and the
 * footer links the sibling pages so a reader can move between them without going back.
 */
export function CmsContentPage({ slug }: CmsContentPageProps) {
  const t = useTranslations();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // Bumped by "Try again" so the effect runs the load once more.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getCmsRepository()
      .getPage(slug, controller.signal)
      .then(
        (page) => {
          if (!controller.signal.aborted) setState({ status: "ready", page });
        },
        (error: unknown) => {
          const failure = cmsLoadFailure(error);
          if (failure && !controller.signal.aborted) setState({ status: failure });
        },
      );
    return () => controller.abort();
  }, [slug, attempt]);

  function retry() {
    setState({ status: "loading" });
    setAttempt((value) => value + 1);
  }

  // "Try again" unmounts with the failure, which would drop keyboard focus to <body>.
  // After a retry, focus lands on the heading of whatever loads next.
  const focusTitle = useCallback(
    (node: HTMLHeadingElement | null) => {
      if (node && attempt > 0) node.focus();
    },
    [attempt],
  );

  return (
    <div className={cn("flex min-h-dvh flex-col print:bg-background", PAGE_GROUND)}>
      <header className="border-b border-hairline bg-card print:hidden">
        <div className={cn(FRAME_CLASS, "flex h-16 items-center")}>
          <Link href="/" className={cn("rounded-md", FOCUS_CLASS)}>
            <BrandLockup className="h-8" />
          </Link>
        </div>
      </header>

      <main className={cn(FRAME_CLASS, "flex flex-1 flex-col py-8 md:py-12")}>
        {state.status === "loading" ? (
          <CmsPageSkeleton />
        ) : state.status === "ready" ? (
          <CmsPageBody page={state.page} titleRef={focusTitle} />
        ) : (
          // Without the page, its name still says where the reader is.
          <div className="flex w-full max-w-3xl flex-col gap-6">
            <h1
              ref={focusTitle}
              tabIndex={-1}
              className="text-title-l font-semibold tracking-tight text-balance outline-none"
            >
              {t(PAGE_LABEL[slug])}
            </h1>
            {state.status === "not-found" ? (
              <Empty className="border border-dashed border-border">
                <EmptyHeader>
                  <EmptyTitle>{t("cmsContentPage_notFound")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            ) : (
              <StatusLine
                tone="error"
                action={
                  <Button variant="outline" onClick={retry}>
                    {t("cmsContentPage_tryAgain")}
                  </Button>
                }
              >
                {t("cmsContentPage_couldNotBeLoaded")}
              </StatusLine>
            )}
          </div>
        )}
      </main>

      <footer className="print:hidden">
        <nav
          aria-label={t("cmsContentPage_aboutThisSite")}
          className={cn(FRAME_CLASS, "flex flex-wrap gap-x-4 pb-8")}
        >
          {CMS_PAGES.map((page) => (
            <Link
              key={page.slug}
              href={page.href}
              aria-current={page.slug === slug ? "page" : undefined}
              className={cn(
                "flex min-h-10 items-center rounded-md text-body-compact text-muted-foreground transition-colors hover:text-foreground",
                "aria-[current=page]:font-medium aria-[current=page]:text-foreground",
                FOCUS_CLASS,
              )}
            >
              {t(PAGE_LABEL[page.slug])}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}

type CmsPageBodyProps = {
  page: CmsPage;
  titleRef: (node: HTMLHeadingElement | null) => void;
};

function CmsPageBody({ page, titleRef }: CmsPageBodyProps) {
  const t = useTranslations();
  const locale = useLocale();
  const sections = useMemo(
    () => cmsSections(page.content, { title: page.title }),
    [page.content, page.title],
  );
  // Only markdown has headings to link; other content types render as plain text.
  const showContents =
    page.contentType === "markdown" && sections.length >= MIN_SECTIONS_FOR_CONTENTS;
  const updated = formatCmsDate(page.updatedAt, locale);

  // A shared link to a section (`/privacy#your-rights`) arrives before the content does,
  // so the browser finds nothing to scroll to. Go there once the headings exist.
  useEffect(() => {
    let id = "";
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return; // A malformed hash (`#%E0%A4`) points nowhere.
    }
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <article
      className={cn("grid gap-6 lg:gap-x-8", showContents ? "lg:grid-cols-4" : "w-full max-w-3xl")}
    >
      <header
        className={cn(
          "flex flex-col gap-2",
          showContents && "lg:col-span-3 lg:col-start-2 lg:row-start-1",
        )}
      >
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="text-title-l font-semibold tracking-tight text-balance break-words outline-none"
        >
          {page.title}
        </h1>
        {page.subtitle ? (
          <p className="text-body text-pretty text-muted-foreground">{page.subtitle}</p>
        ) : null}
        {updated ? (
          <p className="text-body-compact text-muted-foreground tabular-nums">
            {t.rich("cmsContentPage_lastUpdated", {
              date: updated,
              time: (chunks) => <time dateTime={page.updatedAt}>{chunks}</time>,
            })}
          </p>
        ) : null}
      </header>

      {showContents ? (
        <CmsContents sections={sections} className="lg:col-start-1 lg:row-start-2" />
      ) : null}

      <Card
        variant="raised"
        className={cn(
          "gap-6 px-6 py-6 text-body print:border-0 print:px-0 print:py-0 print:shadow-none",
          showContents && "lg:col-span-3 lg:col-start-2 lg:row-start-2",
        )}
      >
        {page.imageUrl ? (
          // A plain <img>: the CMS image host is not in `images.remotePatterns`, so
          // next/image would refuse it. The image is decorative; the title carries the meaning.
          // Wrapped so the Card's own "image first" rule (full-bleed top, no top
          // padding) does not apply: this is a framed image inside the padding.
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={page.imageUrl}
              alt=""
              className="max-h-80 w-full rounded-lg border border-border object-contain"
            />
          </div>
        ) : null}
        <div className="max-w-prose">
          <CmsContentBody
            contentType={page.contentType}
            content={page.content}
            title={page.title}
          />
        </div>
      </Card>
    </article>
  );
}

/** The page's own outline while it loads, so the text does not jump in under a spinner. */
function CmsPageSkeleton() {
  const t = useTranslations();
  return (
    <div
      role="status"
      aria-label={t("spinner_loading")}
      className="flex w-full max-w-3xl flex-col gap-6"
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Card variant="raised" className="gap-4 px-6 py-6">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </Card>
    </div>
  );
}
