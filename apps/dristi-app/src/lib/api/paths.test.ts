import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { toProxyUrl } from "./paths";

describe("toProxyUrl", () => {
  it("sends a backend link through this app's proxy", () => {
    assert.equal(
      toProxyUrl("https://be-rc1.dristi-dev.in/api/v1/dristi-requests/r1/documents/d1/"),
      "/api/v1/dristi-requests/r1/documents/d1/",
    );
    assert.equal(
      toProxyUrl("http://localhost:8000/api/v1/files/f1?inline=1"),
      "/api/v1/files/f1?inline=1",
    );
  });

  it("leaves anything else as it is", () => {
    assert.equal(toProxyUrl("/demo/card.svg"), "/demo/card.svg");
    assert.equal(toProxyUrl("https://example.org/card.jpg"), "https://example.org/card.jpg");
  });
});
