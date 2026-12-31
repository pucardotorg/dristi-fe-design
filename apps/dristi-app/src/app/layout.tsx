import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { AccessProvider } from "@/components/access/access-state";
import { CourtProvider } from "@/components/court/court-provider";
import { FeedbackProvider } from "@/components/feedback-provider";
import { LocaleProvider } from "@/components/shell/locale";
import { ThemeProvider } from "@/components/theme-provider";
import { serverBrandHue, serverCourt, serverCourtText } from "@/lib/court/server";
import { LOCALE_COOKIE, parseLanguageCode } from "@/lib/locale/cookie";

import "./globals.css";
/* App-owned rules on chrome we do not author; globals.css is synced from the DS. */
import "./chrome.css";
/* A state's own brand colour (Gujarat's navy), keyed off `data-brand-hue` below. */
import "./court-palette.css";
import { FlagsProvider } from "@/components/flags/flags-provider";
import { getFlags } from "@/lib/flags/server";
/* How a success, failure, warning or notice arrives (components/feedback). */

/** The tab title names the product the state runs — SARAS 2.0 in Gujarat, never DRISTI. */
export async function generateMetadata(): Promise<Metadata> {
  const courtText = await serverCourtText();
  const product = courtText("DRISTI");
  return {
    title: { default: product, template: `%s · ${product}` },
    description: "PUCAR's platform for NI Act §138 (cheque-dishonour) cases through Indian courts.",
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Which state's court the app runs as (Settings). Read here so the server renders that
  // state's names and numbers from the first paint; see `CourtProvider`.
  const court = await serverCourt();
  const hue = await serverBrandHue(court);
  // From the NEXT_LOCALE cookie via `i18n/request.ts`, so the server-rendered page,
  // the client provider and <html lang> all start in the same language. The cookie can
  // name a language the app has no text for; `locale` is then English, and the switch
  // still shows the chosen language as selected.
  const locale = await getLocale();
  const language = parseLanguageCode((await cookies()).get(LOCALE_COOKIE)?.value);
  // Feature flags, read on the server per request (`lib/flags`), for `useFlag()`.
  const flags = getFlags();

  return (
    <html
      lang={locale}
      dir="ltr"
      suppressHydrationWarning
      // Another state's court is drawn hidden until its text layer has run once
      // (`CourtTextLayer`, `chrome.css`), so Kerala's words never flash first.
      data-court-pending={court === "kerala" ? undefined : ""}
      // Gujarat's brand colour (`court-palette.css`); absent everywhere else.
      data-brand-hue={hue ?? undefined}
      className="h-full antialiased"
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <LocaleProvider initialLanguage={language}>
            <CourtProvider initialCourt={court}>
              {/* Above both route groups, so office access given on a case
                  (/cases) is still there on the People page (/people). */}
              <AccessProvider>
                <FeedbackProvider>
                  <FlagsProvider flags={flags}>{children}</FlagsProvider>
                </FeedbackProvider>
              </AccessProvider>
            </CourtProvider>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
