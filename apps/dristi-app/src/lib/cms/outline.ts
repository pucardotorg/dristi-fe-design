/**
 * The shape of a CMS page's markdown: which headings are its sections, at what level they
 * render, and the ids the "On this page" links point at.
 *
 * Editors write headings at whatever level they like (`#`, `##` …) and often repeat the
 * page title as the first line. The page title is the screen's only `<h1>`, so:
 *
 * - a first heading that repeats the title is dropped;
 * - the shallowest heading level left becomes `<h2>` (a section), and deeper levels keep
 *   their distance below it, capped at `<h6>`;
 * - every section gets a stable, unique id, so a section can be linked and shared.
 *
 * `remarkCmsOutline` does this to the markdown tree when the page renders, and
 * `cmsSections` runs the same plugin to list the sections, so the links and the headings
 * cannot disagree.
 */

import type { Heading, Nodes, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

import type { CmsSection } from "./types";

export type CmsOutlineOptions = {
  /** The page title, to drop a first heading that only repeats it. */
  title: string;
};

/** The plain text of a node: `**Your** rights` → `Your rights`. */
function textOf(node: Nodes): string {
  if ("value" in node) return node.value;
  if ("children" in node) return node.children.map((child) => textOf(child)).join("");
  return "";
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * `4. Your rights` → `4-your-rights`. Letters, combining marks and digits of any script
 * are kept, so a Malayalam or Hindi heading gets a readable id too.
 */
export function sectionId(text: string): string {
  const id = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return id || "section";
}

function collectHeadings(node: Nodes, into: Heading[]): Heading[] {
  if (node.type === "heading") into.push(node);
  if ("children" in node) for (const child of node.children) collectHeadings(child, into);
  return into;
}

function clampDepth(depth: number): Heading["depth"] {
  if (depth <= 2) return 2;
  if (depth >= 6) return 6;
  // 3, 4 or 5: the checks above leave nothing else.
  return depth as Heading["depth"];
}

/** A remark plugin: normalises a CMS page's headings in place (see the file comment). */
export function remarkCmsOutline(options: CmsOutlineOptions) {
  return (tree: Root) => {
    const first = tree.children[0];
    if (first?.type === "heading" && sameText(textOf(first), options.title)) {
      tree.children.shift();
    }

    const headings = collectHeadings(tree, []);
    if (headings.length === 0) return;

    const shallowest = Math.min(...headings.map((heading) => heading.depth));
    const used = new Set<string>();
    for (const heading of headings) {
      heading.depth = clampDepth(heading.depth - shallowest + 2);
      if (heading.depth !== 2) continue;

      const base = sectionId(textOf(heading));
      let id = base;
      for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
      used.add(id);
      heading.data = { ...heading.data, hProperties: { ...heading.data?.hProperties, id } };
    }
  };
}

/** The page's sections, in order, as the rendered headings will carry them. */
export function cmsSections(content: string, options: CmsOutlineOptions): CmsSection[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(content);
  remarkCmsOutline(options)(tree);

  return collectHeadings(tree, [])
    .filter((heading) => heading.depth === 2)
    .map((heading) => {
      const id = heading.data?.hProperties?.id;
      return {
        id: typeof id === "string" ? id : sectionId(textOf(heading)),
        title: textOf(heading),
      };
    });
}
