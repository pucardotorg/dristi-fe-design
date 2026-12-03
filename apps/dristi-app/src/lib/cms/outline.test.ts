import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cmsSections, sectionId } from "./outline";

describe("sectionId", () => {
  it("makes a readable, link-safe id", () => {
    assert.equal(sectionId("4. Your rights"), "4-your-rights");
    assert.equal(sectionId("  Cookies & storage  "), "cookies-storage");
  });

  it("keeps letters of other scripts", () => {
    assert.equal(sectionId("आपके अधिकार"), "आपके-अधिकार");
  });

  it("falls back when nothing is left", () => {
    assert.equal(sectionId("—"), "section");
  });
});

describe("cmsSections", () => {
  it("drops a first heading that repeats the page title", () => {
    const content = "# Privacy\n\n## What we collect\n\nText.\n\n## Your rights\n";
    assert.deepEqual(cmsSections(content, { title: "privacy" }), [
      { id: "what-we-collect", title: "What we collect" },
      { id: "your-rights", title: "Your rights" },
    ]);
  });

  it("treats the shallowest heading level as sections, whatever it is", () => {
    const content = "### One\n\n#### Detail\n\n### Two\n";
    assert.deepEqual(
      cmsSections(content, { title: "Terms" }).map((section) => section.title),
      ["One", "Two"],
    );
  });

  it("keeps a first heading that is not the title", () => {
    const content = "# Who we are\n\n# What we collect\n";
    assert.equal(cmsSections(content, { title: "Privacy" }).length, 2);
  });

  it("gives repeated headings distinct ids", () => {
    const content = "## Contact\n\n## Contact\n";
    assert.deepEqual(
      cmsSections(content, { title: "Support" }).map((section) => section.id),
      ["contact", "contact-2"],
    );
  });

  it("uses the heading's text, not its markdown", () => {
    const content = "## **Your** [rights](/privacy)\n";
    assert.deepEqual(cmsSections(content, { title: "Privacy" }), [
      { id: "your-rights", title: "Your rights" },
    ]);
  });

  it("ignores headings inside code", () => {
    const content = "## Real\n\n```\n## Not a heading\n```\n";
    assert.equal(cmsSections(content, { title: "Terms" }).length, 1);
  });

  it("has no sections when there are no headings", () => {
    assert.deepEqual(cmsSections("Just a paragraph.", { title: "Support" }), []);
  });
});
