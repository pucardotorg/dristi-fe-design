import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * /tour: a self-contained guided tour of the prototype for newcomers and volunteer
 * developers (role-by-role checklist, case stages, glossary). It is one static HTML
 * page, kept as written in `tour.html` beside this file, so it is served as is:
 * outside the app shell, with no data layer and no next-intl text.
 *
 * Read at build time (force-static), so the page is prerendered and the file is not
 * needed at runtime.
 */
export const dynamic = "force-static";

const html = readFileSync(path.join(process.cwd(), "src/app/tour/tour.html"), "utf8");

export function GET() {
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
