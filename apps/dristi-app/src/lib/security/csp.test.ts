import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  connectOriginsFromEnv,
  contentSecurityPolicy,
  FASTERFIXES_DEFAULT_ORIGIN,
  imageOriginsFromEnv,
  LOOKUP_ORIGINS,
} from "./csp";

/** directive → its sources. */
function parse(policy: string): Map<string, string[]> {
  return new Map(
    policy.split(";").map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources];
    }),
  );
}

const KEYWORDS = new Set(["'self'", "'unsafe-inline'", "'unsafe-eval'", "data:", "blob:"]);
const DEV_SOCKETS = ["ws://localhost:*", "ws://127.0.0.1:*"];
const DATA_ORIGIN = "https://data.example.org";
const IMAGE_ORIGIN = "https://media.example.org";
const ALLOWED_BY_DIRECTIVE: Record<string, readonly string[]> = {
  "connect-src": [DATA_ORIGIN, ...DEV_SOCKETS],
  "img-src": [IMAGE_ORIGIN],
};

describe("contentSecurityPolicy — nothing loads from another origin", () => {
  for (const dev of [false, true]) {
    it(`names another origin only where it is given one (${dev ? "dev" : "production"})`, () => {
      const policy = parse(
        contentSecurityPolicy({ dev, connectOrigins: [DATA_ORIGIN], imageOrigins: [IMAGE_ORIGIN] }),
      );
      for (const [directive, sources] of policy) {
        const allowed = ALLOWED_BY_DIRECTIVE[directive] ?? [];
        for (const source of sources) {
          assert.ok(
            KEYWORDS.has(source) || allowed.includes(source),
            `${directive} must not allow ${source}`,
          );
        }
      }
    });
  }

  it("defaults to this origin, and limits every kind of file it loads", () => {
    const policy = parse(contentSecurityPolicy({ dev: false, connectOrigins: [] }));
    assert.deepEqual(policy.get("default-src"), ["'self'"]);
    for (const directive of [
      "script-src",
      "style-src",
      "img-src",
      "font-src",
      "media-src",
      "frame-src",
      "worker-src",
      "object-src",
    ]) {
      assert.equal(
        policy.get(directive)?.[0],
        "'self'",
        `${directive} is set and starts at 'self'`,
      );
    }
  });

  it("leaves form posts unrestricted, for Aadhaar e-sign's post to C-DAC", () => {
    for (const dev of [false, true]) {
      const policy = parse(contentSecurityPolicy({ dev, connectOrigins: [] }));
      assert.ok(
        !policy.has("form-action"),
        "form-action 'self' blocks the e-sign post to C-DAC (components/esign/post-provider-form.ts); a form-action must name C-DAC's origin",
      );
    }
  });

  it("allows eval and the HMR socket in dev only", () => {
    const prod = parse(contentSecurityPolicy({ dev: false, connectOrigins: [] }));
    const dev = parse(contentSecurityPolicy({ dev: true, connectOrigins: [] }));
    assert.ok(!prod.get("script-src")?.includes("'unsafe-eval'"));
    assert.ok(dev.get("script-src")?.includes("'unsafe-eval'"));
    for (const socket of DEV_SOCKETS) {
      assert.ok(!prod.get("connect-src")?.includes(socket));
      assert.ok(dev.get("connect-src")?.includes(socket));
    }
  });

  it("lets the browser call the data origins it is given, once each", () => {
    const policy = parse(
      contentSecurityPolicy({ dev: false, connectOrigins: [DATA_ORIGIN, DATA_ORIGIN] }),
    );
    assert.equal(policy.get("connect-src")?.filter((s) => s === DATA_ORIGIN).length, 1);
  });
});

describe("connectOriginsFromEnv — the data origins this build calls", () => {
  it("is the IFSC and PIN lookups when the feedback widget is off", () => {
    assert.deepEqual(connectOriginsFromEnv({}), LOOKUP_ORIGINS);
    assert.deepEqual(
      connectOriginsFromEnv({ NEXT_PUBLIC_FASTERFIXES_API_ORIGIN: "https://ff.example.org" }),
      LOOKUP_ORIGINS,
    );
    assert.deepEqual(
      connectOriginsFromEnv({ NEXT_PUBLIC_FASTERFIXES_PROJECT_ID: "" }),
      LOOKUP_ORIGINS,
    );
  });

  it("adds FasterFixes' cloud when the widget is on", () => {
    assert.deepEqual(connectOriginsFromEnv({ NEXT_PUBLIC_FASTERFIXES_PROJECT_ID: "proj_x" }), [
      ...LOOKUP_ORIGINS,
      FASTERFIXES_DEFAULT_ORIGIN,
    ]);
  });

  it("adds a self-hosted FasterFixes as its origin alone", () => {
    assert.deepEqual(
      connectOriginsFromEnv({
        NEXT_PUBLIC_FASTERFIXES_PROJECT_ID: "proj_x",
        NEXT_PUBLIC_FASTERFIXES_API_ORIGIN: " https://feedback.internal.example:8443/api/ ",
      }),
      [...LOOKUP_ORIGINS, "https://feedback.internal.example:8443"],
    );
  });

  it("adds nothing for an API origin that is not an http(s) URL", () => {
    for (const bad of ["not a url", "javascript:alert(1)", "ftp://files.example.org"]) {
      assert.deepEqual(
        connectOriginsFromEnv({
          NEXT_PUBLIC_FASTERFIXES_PROJECT_ID: "proj_x",
          NEXT_PUBLIC_FASTERFIXES_API_ORIGIN: bad,
        }),
        LOOKUP_ORIGINS,
      );
    }
  });
});

describe("imageOriginsFromEnv — our own image hosts, from CSP_IMAGE_ORIGINS", () => {
  it("is empty when nothing is set, so images come from this app only", () => {
    assert.deepEqual(imageOriginsFromEnv({}), []);
    assert.deepEqual(imageOriginsFromEnv({ CSP_IMAGE_ORIGINS: "  " }), []);
    const policy = parse(contentSecurityPolicy({ dev: false, connectOrigins: [] }));
    assert.deepEqual(policy.get("img-src"), ["'self'", "data:", "blob:"]);
  });

  it("keeps each listed host's origin, comma- or space-separated, once each", () => {
    assert.deepEqual(
      imageOriginsFromEnv({
        CSP_IMAGE_ORIGINS:
          "https://media.example.org, https://media.example.org/cms/ http://localhost:8000\nhttps://img.example.org",
      }),
      ["https://media.example.org", "http://localhost:8000", "https://img.example.org"],
    );
  });

  it("drops anything that is not an http(s) URL, so nothing opens images to every site", () => {
    assert.deepEqual(
      imageOriginsFromEnv({
        CSP_IMAGE_ORIGINS:
          "* https: data: media.example.org javascript:alert(1) ftp://f.example.org",
      }),
      [],
    );
  });

  it("puts the image hosts in img-src and nowhere else", () => {
    const policy = parse(
      contentSecurityPolicy({ dev: false, connectOrigins: [], imageOrigins: [IMAGE_ORIGIN] }),
    );
    assert.deepEqual(policy.get("img-src"), ["'self'", "data:", "blob:", IMAGE_ORIGIN]);
    for (const [directive, sources] of policy) {
      if (directive !== "img-src") assert.ok(!sources.includes(IMAGE_ORIGIN), directive);
    }
  });
});
