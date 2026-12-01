import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";

/*
 * Lints with the app's real eslint.config.mjs, not the rule on its own: in flat config a
 * later block that names a rule replaces its options for the files it matches, and that
 * is how the no-public-CDN bans were lost under the data-seam rules (issue #44). Each case
 * runs in every folder those blocks cover, and one they don't.
 */

const APP_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const RULE = "self-hosted/no-remote-assets";
const FOLDERS = [
  "src/app/probe/page.tsx",
  "src/app/api/probe/route.tsx",
  "src/components/probe/probe.tsx",
  "src/lib/probe/probe.tsx",
  "src/provakil/probe.tsx",
];

const eslint = new ESLint({ cwd: APP_ROOT });

async function hits(code: string, file: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: join(APP_ROOT, file) });
  return result.messages.filter((message) => message.ruleId === RULE).length;
}

// Built at run time so this file names no CDN host itself, which the rule would flag.
const cdnHost = ["unpkg", "com"].join(".");

describe("self-hosted/no-remote-assets, in the app's real lint config", () => {
  for (const file of FOLDERS) {
    describe(file, () => {
      it("is on as an error", async () => {
        const config = await eslint.calculateConfigForFile(join(APP_ROOT, file));
        assert.equal(config.rules?.[RULE]?.[0], 2);
      });

      it("refuses next/font/google", async () => {
        assert.equal(await hits(`import { Inter } from "next/font/google";\nInter;`, file), 1);
        assert.equal(await hits(`export { Inter } from "next/font/google";`, file), 1);
      });

      it("refuses a remote file on an element that loads it", async () => {
        const code = `export const A = () => (
          <>
            <script src="https://cdn.example.org/a.js" />
            <img src={\`//img.example.org/\${"b"}.png\`} alt="" />
            <iframe src={"https://player.example.org/embed"} title="t" />
          </>
        );`;
        assert.equal(await hits(code, file), 3);
      });

      it("checks every srcSet candidate, not just the first", async () => {
        const code = `export const A = () => (
          <>
            <img srcSet="/images/local.webp 1x, https://cdn.example.org/b.webp 2x" alt="" />
            <img srcSet={\`/local.webp 1x,//cdn.example.org/\${"c"}.webp 2x\`} alt="" />
            <img srcSet="/a.webp 1x, /b.webp 2x" alt="" />
          </>
        );`;
        assert.equal(await hits(code, file), 2);
      });

      it("refuses a CDN host named in any string", async () => {
        assert.equal(await hits(`export const u = "see https://${cdnHost}/react";`, file), 1);
      });

      it("leaves navigation links and the app's own files alone", async () => {
        const code = `export const A = () => (
          <>
            <a href="https://nalsa.gov.in/">NALSA</a>
            <img src="/brand/on-courts-logo.svg" srcSet="/a.webp 1x, /b.webp 2x" alt="" />
          </>
        );`;
        assert.equal(await hits(code, file), 0);
      });
    });
  }
});
