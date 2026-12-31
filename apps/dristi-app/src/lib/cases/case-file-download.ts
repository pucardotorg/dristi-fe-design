/**
 * What a downloaded case file holds (case-file.md CFL-10 to CFL-12, CFL-26). The
 * download follows the case file on screen, its format and its numbers, so it is cut
 * from the same tree (`caseFileTree`), never from a list of its own.
 */
import { isCaseFileFolder, type CaseFileNode } from "./case-file";
import { caseFileBaseId } from "./case-file-format";
import type { CaseFileDocument } from "./types";

/** The kinds of document shown under another document (case-file.md §6.2). */
export type LinkedKind = "attachments" | "objections" | "reports" | "orders";

export const LINKED_KIND_ORDER: LinkedKind[] = ["attachments", "objections", "reports", "orders"];

/** A section the person can leave out, with its sub-sections if it has any (CFL-11). */
export type SectionChoice = {
  id: string;
  number: string;
  label: string;
  parts: { id: string; number: string; label: string }[];
};

/** Every section of the case file, and the sub-sections inside each. */
export function caseFileSectionChoices(tree: CaseFileNode[]): SectionChoice[] {
  return tree.map((node) => ({
    id: node.id,
    number: node.number,
    label: node.label,
    parts: isCaseFileFolder(node)
      ? (node.children ?? [])
          .filter(isCaseFileFolder)
          .map((part) => ({ id: part.id, number: part.number, label: part.label }))
      : [],
  }));
}

/** The ids a choice puts in the download: its sub-sections, or the section itself. */
export function choiceIds(choice: SectionChoice): string[] {
  return choice.parts.length > 0 ? choice.parts.map((part) => part.id) : [choice.id];
}

/** Which kind a document shown under another one is, or null for one that is not. */
export function linkedKindOf(documents: CaseFileDocument[], nodeId: string): LinkedKind | null {
  const doc = documents.find((item) => item.id === caseFileBaseId(nodeId));
  if (!doc) return null;
  if (doc.submittedWith) return "attachments";
  if (doc.objectsTo) return "objections";
  if (doc.reportOn) return "reports";
  return doc.category === "orders" ? "orders" : null;
}

/** A document, with the folders above it, top first. */
export type PlacedLeaf = { leaf: CaseFileNode; path: CaseFileNode[] };

function placedLeaves(nodes: CaseFileNode[], path: CaseFileNode[]): PlacedLeaf[] {
  return nodes.flatMap((node) => [
    ...(isCaseFileFolder(node) ? [] : [{ leaf: node, path }]),
    ...(node.children ? placedLeaves(node.children, [...path, node]) : []),
  ]);
}

/** Whether a document sits under another document rather than in a folder (CFL-03). */
export function isLinkedLeaf({ path }: PlacedLeaf): boolean {
  const parent = path[path.length - 1];
  return Boolean(parent && !isCaseFileFolder(parent));
}

function bare(node: CaseFileNode): CaseFileNode {
  return { ...node, children: undefined };
}

/**
 * The tree in the shape the PDF bundle reads (`buildCaseFileBundle`): each section
 * once, holding the documents kept, in the order and with the numbers they have on
 * screen. A section left with nothing is left out. A section that is one document
 * with documents linked to it becomes a section holding them all.
 */
export function caseFileBundleTree(
  tree: CaseFileNode[],
  keep: (placed: PlacedLeaf) => boolean,
): CaseFileNode[] {
  return tree.flatMap((top) => {
    const kept = placedLeaves([top], []).filter(keep);
    if (kept.length === 0) return [];
    if (isCaseFileFolder(top)) return [{ ...top, children: kept.map(({ leaf }) => bare(leaf)) }];
    if (kept.length === 1 && kept[0].leaf === top) return [bare(top)];
    return [
      {
        id: `${top.id}-section`,
        number: top.number,
        label: top.label,
        children: kept.map(({ leaf }) => bare(leaf)),
      },
    ];
  });
}

/**
 * "Only some sections" (CFL-11): a document is kept when a picked section or
 * sub-section holds it, unless it is a linked document of a kind left out.
 */
export function keepPicked(
  picked: Set<string>,
  leftOut: Set<LinkedKind>,
  documents: CaseFileDocument[],
): (placed: PlacedLeaf) => boolean {
  return (placed) => {
    const inPicked =
      picked.has(placed.leaf.id) || placed.path.some((ancestor) => picked.has(ancestor.id));
    if (!inPicked) return false;
    if (!isLinkedLeaf(placed)) return true;
    const kind = linkedKindOf(documents, placed.leaf.id);
    return !kind || !leftOut.has(kind);
  };
}
