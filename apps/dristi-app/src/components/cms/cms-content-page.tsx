"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { BrandLockup } from "@/components/brand-lockup";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusLine } from "@/components/ui/status-line";
import { cmsLoadFailure, formatCmsDate } from "@/lib/cms/cms-page";
import { getCmsRepository } from "@/lib/cms/data";
import { cmsSections } from "@/lib/cms/outline";
import { CMS_PAGES } from "@/lib/cms/pages";
import type { CmsPage, CmsSection, CmsSlug } from "@/lib/cms/types";

import { CmsContentBody } from "./cms-content-body";
import { CmsBackToTop } from "./cms-back-to-top";
import { CmsContentsAside, CmsContentsFold, useCurrentSection } from "./cms-contents";

/** Fewer sections than this read top to bottom; a contents list would only add noise. */
const MIN_SECTIONS_FOR_CONTENTS = 3;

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

const NO_SECTIONS: CmsSection[] = [];

/**
 * A page whose words come from the CMS (terms, privacy, support), laid out the way
 * well-run help centres do it (Airbnb's help articles were the reference):
 *
 * - the product's own top bar — sticky, 56px, white, hairline under it, the breadcrumb in
 *   the bar — so the page reads as part of the app, not a document dropped on top of it;
 * - the text on white in the left column, at a readable measure, with no card around it;
 * - "On this page" in an outlined card beside it that stays in view, and folded under
 *   the title on a phone;
 * - the sign-in screens' policy footer, and "Back to top" once a long page is scrolled.
 *
 * One address for everyone: signed-out readers arrive from the sign-in footers, signed-in
 * ones from Settings, and the breadcrumb's Home is the way out for both.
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

  const page = state.status === "ready" ? state.page : null;
  const sections = useMemo(
    () =>
      page && page.contentType === "markdown"
        ? cmsSections(page.content, { title: page.title })
        : NO_SECTIONS,
    [page],
  );
  const contents = sections.length >= MIN_SECTIONS_FOR_CONTENTS ? sections : NO_SECTIONS;
  const current = useCurrentSection(contents);

  const label = page?.title ?? t(PAGE_LABEL[slug]);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* The app's top bar (`shell/top-bar.tsx`): same height, fill, seam and trail. */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-card print:hidden">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="shrink-0 rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <BrandLockup className="h-7" />
          </Link>
          <Separator orientation="vertical" className="h-5! shrink-0 self-center! bg-hairline" />
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="shrink-0">
                <BreadcrumbLink asChild>
                  <Link href="/">{t("cmsContentPage_home")}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="shrink-0" />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate font-medium">{label}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-8 pb-16 lg:px-8 lg:pt-12">
        <div className="grid gap-x-12 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            {state.status === "loading" ? (
              <CmsPageSkeleton />
            ) : state.status === "ready" ? (
              <CmsPageBody
                page={state.page}
                titleRef={focusTitle}
                contents={contents}
                current={current}
              />
            ) : (
              // Without the page, its name still says where the reader is.
              <div className="flex flex-col gap-6">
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
          </div>

          {contents.length > 0 ? (
            // Starts level with the text, below the title block; sticks under the top bar.
            <aside className="hidden lg:col-span-4 lg:col-start-9 lg:block print:hidden">
              <Card
                size="sm"
                className="sticky top-20 max-h-[calc(100dvh-7rem)] overflow-y-auto px-1 py-3"
              >
                <CmsContentsAside sections={contents} current={current} />
              </Card>
            </aside>
          ) : null}
        </div>
      </main>

      {/* The sign-in screens' footer, line for line, with the open page marked. The dots
          are decorative and stay out of the accessibility tree. */}
      <footer className="print:hidden">
        <nav
          aria-label={t("cmsContentPage_aboutThisSite")}
          className="flex flex-wrap items-center justify-center gap-x-2 border-t border-border px-6 py-2 text-caption text-muted-foreground"
        >
          {CMS_PAGES.map((item, index) => (
            <span key={item.slug} className="flex items-center gap-2">
              {index > 0 ? <span aria-hidden>·</span> : null}
              <Button
                variant="link"
                asChild
                className="h-10 px-0 text-caption text-muted-foreground aria-[current=page]:text-foreground"
              >
                <Link href={item.href} aria-current={item.slug === slug ? "page" : undefined}>
                  {t(PAGE_LABEL[item.slug])}
                </Link>
              </Button>
            </span>
          ))}
        </nav>
      </footer>

      <CmsBackToTop />
    </div>
  );
}

type CmsPageBodyProps = {
  page: CmsPage;
  titleRef: (node: HTMLHeadingElement | null) => void;
  contents: CmsSection[];
  current: string | null;
};

function CmsPageBody({ page, titleRef, contents, current }: CmsPageBodyProps) {
  const t = useTranslations();
  const locale = useLocale();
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
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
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

      {contents.length > 0 ? <CmsContentsFold sections={contents} current={current} /> : null}

      {page.imageUrl ? (
        // A plain <img>: the CMS image host is not in `images.remotePatterns`, so
        // next/image would refuse it. The image is decorative; the title carries the meaning.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={page.imageUrl}
          alt=""
          className="max-h-80 w-full rounded-lg border border-border object-contain"
        />
      ) : null}

      <CmsContentBody contentType={page.contentType} content={page.content} title={page.title} />
    </article>
  );
}

/** The page's own outline while it loads, so the text does not jump in under a spinner. */
function CmsPageSkeleton() {
  const t = useTranslations();
  return (
    <div role="status" aria-label={t("spinner_loading")} className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </div>
  );
}
