"use client";

import Link from "next/link";
import { useState } from "react";
import { useCaseRouter } from "@/components/cases/case-reader";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  ListChecksIcon,
  PanelLeftOpenIcon,
  UnplugIcon,
} from "lucide-react";

import { DigitalRecord } from "@/components/cases/digital-record";
import { DocumentPreviewActions } from "@/components/cases/document-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { useChromePageDialog } from "@/components/chrome/app-chrome";
import { BranchElbow, BranchStem } from "@/components/chrome/tree-branch";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ancestorIds,
  caseFileDocHref,
  caseFilePdfSrc,
  fileNumberLabel,
  findNode,
  firstLeaf,
  flattenLeaves,
  isCaseFileFolder,
  type CaseFileNode,
  type CaseFileView,
} from "@/lib/cases/case-file";
import { caseFileDigitalPane } from "@/lib/cases/case-file-digital";
import { caseFileBaseId, isMarkableCaseFileDoc } from "@/lib/cases/case-file-format";
import {
  MarkEvidenceDialog,
  useCanMarkEvidence,
  type MarkTarget,
} from "@/components/cases/mark-evidence-dialog";
import { useHeldDocuments } from "@/components/cases/use-numbering-orders";
import { useCaseFileTree } from "@/components/cases/use-case-file-tree";
import { buildCaseFileBundle, saveBlob } from "@/lib/cases/case-file-bundle";
import { caseFileBundleTree } from "@/lib/cases/case-file-download";
import { type ComplaintPane } from "@/lib/cases/complaint";
import { partiesLabel, type CaseFileDocument, type CaseRecord } from "@/lib/cases/types";
import { useCaseFile } from "@/lib/cases/use-case-file";
import { useCaseNumber, useCourtText } from "@/components/court/court-provider";
import { PageOutcome, StatusLine } from "@/components/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";

import { DOCUMENT_GROUND } from "./document-ground";
import { COLLAPSE_MOTION, glideToTop } from "./motion";
import { PdfViewer, parsePdfSrc } from "./pdf-viewer";
import { useTranslations } from "next-intl";

/**
 * One Case file region — index and document share a Card so they cannot
 * scroll apart (Laws: grouped content gets a border). The panel fills the
 * leftover scrollport and stays there. The Case file and document titles
 * sit outside the scroll; a long category (Orders) moves inside the
 * index, not the page. PDF and digital are two reads of the same paper;
 * only the nested document pane moves on the right.
 * Categories stay independently open.
 *
 * Phone: the index moves into a Sheet so the page stays the document
 * (RESPONSIVE — stack / overlay before splitting).
 */
export function CaseFile({
  record,
  docId,
  view,
}: {
  record: CaseRecord;
  docId: string;
  view: CaseFileView;
}) {
  const t = useTranslations();
  const state = useCaseFile(record.id);

  if (state.status === "loading") {
    return (
      <Card variant="raised" className="flex flex-col gap-3 p-4" aria-busy>
        <span className="sr-only" role="status">
          {t("casesCaseFile_loadingCaseFile")}
        </span>
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-8 w-full max-w-72 rounded-lg" />
        ))}
      </Card>
    );
  }
  if (state.status === "not-connected") {
    return (
      <PageOutcome
        tone="neutral"
        icon={UnplugIcon}
        title={t("casesCaseFile_caseFileIsntConnectedYet")}
        body={t("casesPage_thisPartOfDristiIsntConnected")}
      />
    );
  }
  if (state.status === "error") {
    return (
      <StatusLine tone="error" still title={t("casesCaseFile_caseFileCouldNotBeLoaded")}>
        {t("casesCaseFile_refreshThePageToTryAgain")}
      </StatusLine>
    );
  }
  return <CaseFileReady record={record} docId={docId} view={view} documents={state.documents} />;
}

function CaseFileReady({
  record,
  docId,
  view,
  documents,
}: {
  record: CaseRecord;
  docId: string;
  view: CaseFileView;
  documents: CaseFileDocument[];
}) {
  const t = useTranslations();
  const router = useCaseRouter();
  const caseNumberText = useCaseNumber();
  const courtText = useCourtText();

  /* Marking from the case file (DSB-20), for a seat that marks evidence. */
  const canMark = useCanMarkEvidence(record);
  // Where the page column sits beside the rail, so the floating bar centres over it.
  const pageColumn = useChromePageDialog();
  const { tree, exhibitFor } = useCaseFileTree(record, documents);
  const heldIn = useHeldDocuments(canMark ? record.id : undefined);
  const [marking, setMarking] = useState<MarkTarget[] | null>(null);
  /* Only the categories in case-file.md §1.2 can be marked (CFL-22), only once, and not
     while an order not yet signed is already marking or changing it. */
  const markable = (nodeId: string) =>
    canMark &&
    isMarkableCaseFileDoc(documents, nodeId) &&
    !exhibitFor(caseFileBaseId(nodeId)) &&
    !heldIn(caseFileBaseId(nodeId));

  /* Several documents at once (CFL-24, CFL-26): Select puts a tick box on every
     document in the index, and a bar under it acts on the ticked ones. */
  const [selecting, setSelecting] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const [selectError, setSelectError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  /* In the order the index shows them, which is the order they take numbers in. */
  const tickedLeaves = flattenLeaves(tree).filter((leaf) => ticked.has(leaf.id));

  function stopSelecting() {
    setSelecting(false);
    setTicked(new Set());
    setSelectError(null);
  }

  function toggleTicked(id: string) {
    setSelectError(null);
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function downloadTicked() {
    if (tickedLeaves.length === 0) {
      setSelectError(t("casesCaseFile_tickAtLeastOneDocument"));
      return;
    }
    setDownloading(true);
    setSelectError(null);
    try {
      // One PDF in the case file's own order and numbers, as the full download is.
      const number = caseNumberText(record.caseNumber);
      const hasParties = record.parties.complainant.length > 0 && record.parties.accused.length > 0;
      const blob = await buildCaseFileBundle(
        caseFileBundleTree(tree, ({ leaf }) => ticked.has(leaf.id)),
        {
          caseNumber: number,
          title: courtText(hasParties ? partiesLabel(record) : record.caseNumber),
          court: courtText(record.court),
        },
      );
      saveBlob(blob, `${number.replace(/[^\w-]+/g, "-")}-selected-documents.pdf`);
      stopSelecting();
    } catch {
      setSelectError(t("casesCaseFile_theDocumentsCouldNotBeDownloaded"));
    } finally {
      setDownloading(false);
    }
  }

  function markTicked() {
    if (tickedLeaves.length === 0) {
      setSelectError(t("casesCaseFile_tickAtLeastOneDocument"));
      return;
    }
    const blocked = tickedLeaves.find((leaf) => !markable(leaf.id));
    if (blocked) {
      const id = caseFileBaseId(blocked.id);
      const why = exhibitFor(id)
        ? "casesCaseFile_labelIsAlreadyAnExhibit"
        : heldIn(id)
          ? "casesCaseFile_labelIsWaitingInAnOrder"
          : "casesCaseFile_labelCantBeMarkedAsEvidence";
      setSelectError(t(why, { label: blocked.label }));
      return;
    }
    // A document ticked in two places (CFL-04) is marked once.
    const targets = new Map<string, MarkTarget>();
    for (const leaf of tickedLeaves) {
      const id = caseFileBaseId(leaf.id);
      if (!targets.has(id)) targets.set(id, { id, title: leaf.label });
    }
    setMarking([...targets.values()]);
  }

  /* `full`: the side panel on phones and tablets, where it spans the panel under the
     heading at full size (owner, Dec 17). On the desk it sits beside the heading. */
  const selectToggle = (full = false) => (
    <Button
      type="button"
      variant="outline"
      /* A step down from sm, text with it (owner, 2026-12-16: it read too tall). On touch
         it keeps the DS's 40px target. */
      size={full ? "default" : "xs"}
      className={full ? "w-full" : "pointer-coarse:h-10 pointer-coarse:px-3"}
      aria-pressed={selecting}
      onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
    >
      {/* The checklist says it picks several documents (owner, 2026-12-16: "Select" alone
          didn't say what it did), and the label now says it too: Make selection (owner,
          Dec 17). */}
      {selecting ? null : <ListChecksIcon data-icon="inline-start" aria-hidden />}
      {selecting ? t("common_cancel") : t("casesCaseFile_select")}
    </Button>
  );
  const selectBar = (compact: boolean) => (
    <CaseFileSelectBar
      compact={compact}
      count={tickedLeaves.length}
      error={selectError}
      busy={downloading}
      onClear={() => {
        setTicked(new Set());
        setSelectError(null);
      }}
      onDownload={downloadTicked}
      onMark={canMark ? markTicked : undefined}
    />
  );
  const asked = findNode(tree, docId);
  const shownId = asked && !isCaseFileFolder(asked) ? docId : (firstLeaf(tree)?.id ?? docId);
  const selected = findNode(tree, shownId);
  const pane = caseFileDigitalPane(record, caseFileBaseId(shownId));
  const isLeaf = Boolean(selected && !isCaseFileFolder(selected));
  const leaf = selected && !isCaseFileFolder(selected) ? selected : undefined;
  // The same src the pane renders, so Download and Full view hand over the
  // page the reader is actually on rather than the top of the file.
  const leafSrc = leaf ? caseFilePdfSrc(leaf) : undefined;
  const leafLabel = leaf?.label;
  const [sheetOpen, setSheetOpen] = useState(false);
  // The open document shows what is linked to it, as it does when its row is clicked.
  const [openIds, setOpenIds] = useState(() => new Set([...ancestorIds(tree, shownId), shownId]));

  function selectDoc(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      for (const ancestor of ancestorIds(tree, id)) next.add(ancestor);
      return next;
    });
    router.replace(caseFileDocHref(record.id, id, view), { scroll: false });
    setSheetOpen(false);
  }

  function setFolderOpen(id: string, open: boolean) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const indexProps = {
    nodes: tree,
    selectedId: shownId,
    openIds,
    onSelect: selectDoc,
    onFolderOpenChange: setFolderOpen,
    evidence: {
      canMark: markable,
      onMark: (nodeId: string) => {
        const title = findNode(tree, nodeId)?.label;
        if (title && markable(nodeId)) setMarking([{ id: caseFileBaseId(nodeId), title }]);
      },
      orderHref: (nodeId: string) => heldIn(caseFileBaseId(nodeId)),
    },
    selection: selecting ? { selected: ticked, onToggle: toggleTicked } : undefined,
  };

  /* On the desk layout the tab row stays put under the top bar
     (`CaseSectionTabs`), so the viewer sticks just under the tabs' divider and
     gives up their height, read off the variable the row publishes. Less the
     gap above it and the page's bottom padding, it fits the window exactly:
     the page scrolls only as far as the header's height, then the list and
     the document do the scrolling. */
  return (
    <div className="sticky top-0 z-10 flex h-[calc(100svh-theme(spacing.14)-theme(spacing.6))] w-full flex-col gap-4 bg-muted dark:bg-background md:pointer-fine:top-[calc(theme(spacing.14)+var(--case-tabs-h,0px))] md:landscape:top-[calc(theme(spacing.14)+var(--case-tabs-h,0px))] md:pointer-fine:h-[calc(100svh-theme(spacing.14)-var(--case-tabs-h,0px)-theme(spacing.4)-theme(spacing.8))] md:landscape:h-[calc(100svh-theme(spacing.14)-var(--case-tabs-h,0px)-theme(spacing.4)-theme(spacing.8))] md:pointer-fine:gap-0 md:landscape:gap-0">
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full shrink-0 justify-between md:pointer-fine:hidden md:landscape:hidden"
          >
            {/* The panel glyph says where the list comes from: a side panel
                from the left, not a page and not a menu (owner, Sept 21). */}
            <span className="flex items-center gap-2">
              <PanelLeftOpenIcon aria-hidden />
              {t("casesCaseFile_browseCaseFile")}
            </span>
            <ChevronRightIcon aria-hidden className="text-muted-foreground" />
          </Button>
        </SheetTrigger>
        {/* Only the list scrolls: the heading, with Select beside it, stays put
            above it, and the close button with it (owner, Dec 10). */}
        <SheetContent side="left" className="w-full gap-0 overflow-hidden p-0 sm:max-w-sm">
          {/* Make selection sits under the heading at full width, not beside it: beside it,
              in a phone's panel, it squeezed "Case file" onto two lines (owner, Dec 17). */}
          <SheetHeader className="shrink-0 items-stretch gap-3 border-b border-hairline">
            {/* Only the heading keeps clear of the close button; the button below spans
                the panel, lining up with the list's rows. */}
            <div className="flex min-w-0 flex-col gap-0.5 pr-10">
              <SheetTitle className="text-title-s font-semibold">
                {t("casesCaseFile_caseFile")}
              </SheetTitle>
              <SheetDescription>{t("casesCaseFile_chooseADocumentToOpen")}</SheetDescription>
            </div>
            {selectToggle(true)}
          </SheetHeader>
          {/* Room under the last row while selecting, so the bar never covers it. */}
          <div
            className={cn("min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6", selecting && "pb-48")}
          >
            <nav aria-label={t("casesCaseFile_caseFile")}>
              <CaseFileIndex {...indexProps} />
            </nav>
          </div>
          {/* Under the thumb, floating over the list clear of the panel's bottom edge
              (the filings list's touch bar). */}
          {selecting ? (
            <div className="pointer-events-none absolute inset-x-4 bottom-[calc(--spacing(8)+env(safe-area-inset-bottom))] z-10">
              {selectBar(true)}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <Card
        variant="raised"
        className="flex min-h-0 flex-1 flex-col overflow-hidden py-0 hover:bg-card md:pointer-fine:flex-row md:landscape:flex-row md:pointer-fine:items-stretch md:landscape:items-stretch md:pointer-fine:gap-0 md:landscape:gap-0"
      >
        {/* 20rem from 1280px, up from 18rem (owner, Dec 17): the list read cramped. The
            document beside it gives up the 32px. Below 1280px it keeps 18rem: at 1024px
            with the side menu open the document would be narrower than the list. */}
        <div className="hidden min-h-0 w-72 shrink-0 xl:w-80 flex-col gap-2 overflow-hidden p-4 md:pointer-fine:flex md:landscape:flex">
          {/* The row height of the document's title bar beside it, so the two
              headings and the PDF/Digital switch share one centre line. */}
          <div className="flex min-h-10 shrink-0 items-center justify-between gap-2 pl-2">
            <h2 className="text-body font-semibold">{t("casesCaseFile_caseFile")}</h2>
            {selectToggle()}
          </div>
          <ScrollArea type="always" className="min-h-0 flex-1">
            <nav aria-label={t("casesCaseFile_caseFile")}>
              <CaseFileIndex {...indexProps} />
            </nav>
          </ScrollArea>
        </div>
        <Separator
          orientation="vertical"
          className="hidden self-stretch bg-hairline md:pointer-fine:block md:landscape:block"
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden p-4">
          {/* On the desk, one line: the name on the left, level with the switch and
              the two actions at the far right, any badges under the name. When a
              long name leaves no room, the switch and actions move up to a line of
              their own above it (wrap-reverse), never below. On tablets and phones
              the switch and actions always take the top line and the name sits
              under them at full width (owner, Dec 10). */}
          <div className="flex shrink-0 flex-col-reverse gap-3 md:pointer-fine:flex-row md:pointer-fine:flex-wrap-reverse md:pointer-fine:items-end md:pointer-fine:gap-x-4 md:landscape:flex-row md:landscape:flex-wrap-reverse md:landscape:items-end md:landscape:gap-x-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2 md:pointer-fine:min-w-[min(100%,18rem)] md:landscape:min-w-[min(100%,18rem)]">
              {/* pt-2 sets the name's first line level with the 40px controls. */}
              <h2 className="min-w-0 text-body font-semibold md:pointer-fine:pt-2 md:landscape:pt-2">
                {selected && !isCaseFileFolder(selected)
                  ? selected.label
                  : t("casesCaseFile_caseFile")}
              </h2>
              {view === "digital" && pane?.badges && pane.badges.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {pane.badges.map((badge) => (
                    <Badge key={badge} variant="secondary">
                      {badge}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
            {isLeaf ? (
              <div className="flex flex-wrap items-center justify-between gap-2 md:ml-auto md:justify-end-safe">
                <DocumentViewSwitch
                  view={view}
                  onViewChange={(next) => {
                    router.replace(caseFileDocHref(record.id, shownId, next), { scroll: false });
                  }}
                />
                {/*
                  The pane's two reads share one grid cell, so the actions
                  cannot hang off a preview header the way they do everywhere
                  else — they compose the shared row here instead. They stay
                  put across the toggle: both act on the paper, which is what
                  a case file item is, whichever read is open.
                */}
                {leafSrc && leafLabel ? (
                  <DocumentPreviewActions
                    title={leafLabel}
                    source={{ kind: "src", src: leafSrc }}
                    download={{
                      href: leafSrc,
                      label: `Download ${leafLabel} PDF`,
                    }}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
          <DocumentPane caseId={record.id} node={selected} pane={pane} view={view} />
        </div>
      </Card>
      {/* On the desk the bar floats at the bottom of the window, centred over the page
          column (not the whole window, which starts under the rail), wherever the page
          is scrolled. */}
      {selecting ? (
        <div
          className={cn(
            "pointer-events-none fixed inset-x-6 bottom-6 z-30 hidden justify-center md:pointer-fine:flex md:landscape:flex",
            pageColumn,
          )}
        >
          {selectBar(false)}
        </div>
      ) : null}
      {canMark ? (
        <MarkEvidenceDialog
          record={record}
          documents={marking}
          onOpenChange={(open) => {
            if (!open) setMarking(null);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Exported for `order-case-file.tsx`: the order composer reads a document
 * from the same case-file tree while writing an order, and this is the
 * whole of the tree's accessible behaviour — focus rings, `aria-current`,
 * scroll-into-view — not something a second screen should rebuild.
 */
export function CaseFileIndex({
  nodes,
  selectedId,
  openIds,
  onSelect,
  onFolderOpenChange,
  evidence,
  selection,
  depth = 0,
}: {
  nodes: CaseFileNode[];
  selectedId: string;
  openIds: Set<string>;
  onSelect: (id: string) => void;
  onFolderOpenChange: (id: string, open: boolean) => void;
  /**
   * Marking a leaf as evidence, for a seat that marks evidence (DSB-12, DSB-20).
   * A marked leaf carries its exhibit number in its name (case-file.md CFL-31).
   * Absent where the tree is only read (the order composer).
   */
  evidence?: {
    canMark: (id: string) => boolean;
    onMark: (id: string) => void;
    /** The order already marking or changing this document, until it is signed. */
    orderHref: (id: string) => string | undefined;
  };
  /** Ticking documents to act on several at once (CFL-24, CFL-26); absent when not selecting. */
  selection?: {
    selected: Set<string>;
    onToggle: (id: string) => void;
  };
  depth?: number;
}) {
  const t = useTranslations();
  return (
    <ul className="flex flex-col">
      {nodes.map((node, index) => (
        <li key={node.id} className={depth > 0 ? "relative" : undefined}>
          {isCaseFileFolder(node) ? (
            <Collapsible
              open={openIds.has(node.id)}
              onOpenChange={(open) => onFolderOpenChange(node.id, open)}
            >
              <div className={cn(rowShell, "relative")}>
                <CollapsibleTrigger
                  className={cn(
                    rowClass,
                    "font-medium",
                    depthPad[Math.min(depth, depthPad.length - 1)],
                  )}
                  onClick={(event) => {
                    if (openIds.has(node.id)) return;
                    const item = event.currentTarget.closest("li");
                    if (!(item instanceof HTMLElement)) return;
                    /* One frame, so the folder has mounted its content and
                       the glide starts with the opening, not after it. */
                    requestAnimationFrame(() => scrollNodeIntoIndex(item));
                  }}
                >
                  <IndexLabel number={node.number} label={node.label} />
                  <ChevronDownIcon
                    className="pointer-events-none mt-0.5 size-4 shrink-0 text-muted-foreground group-aria-expanded/file-row:hidden"
                    aria-hidden
                  />
                  <ChevronUpIcon
                    className="pointer-events-none mt-0.5 hidden size-4 shrink-0 text-muted-foreground group-aria-expanded/file-row:inline"
                    aria-hidden
                  />
                </CollapsibleTrigger>
                {/* The folder's stem down to its items (owner, Dec 2). */}
                {openIds.has(node.id) && node.children?.length ? (
                  <BranchStem x={branchX(depth)} className={BRANCH_STEM_TOP} />
                ) : null}
              </div>
              <CollapsibleContent className={COLLAPSE_MOTION}>
                {node.children && node.children.length > 0 ? (
                  <CaseFileIndex
                    nodes={node.children}
                    selectedId={selectedId}
                    openIds={openIds}
                    onSelect={onSelect}
                    onFolderOpenChange={onFolderOpenChange}
                    evidence={evidence}
                    selection={selection}
                    depth={depth + 1}
                  />
                ) : (
                  <p
                    className={cn(
                      "py-1.5 text-body-compact text-muted-foreground",
                      depthPad[Math.min(depth + 1, depthPad.length - 1)],
                    )}
                  >
                    {t("casesCaseFile_noneInThisFileYet")}
                  </p>
                )}
              </CollapsibleContent>
            </Collapsible>
          ) : (
            <Collapsible
              open={openIds.has(node.id)}
              onOpenChange={(open) => onFolderOpenChange(node.id, open)}
            >
              <div className={cn(rowShell, "relative")}>
                {selection ? (
                  /* Selecting: the whole row ticks the document; a document with
                     documents linked to it keeps a chevron to show them. */
                  <div className="relative">
                    <label
                      className={cn(
                        rowClass,
                        "cursor-pointer justify-start",
                        depthPad[Math.min(depth, depthPad.length - 1)],
                        node.children && "pr-12",
                        selection.selected.has(node.id) && "bg-accent hover:bg-accent",
                      )}
                    >
                      <Checkbox
                        checked={selection.selected.has(node.id)}
                        onCheckedChange={() => selection.onToggle(node.id)}
                        className="mt-0.5"
                      />
                      <IndexLabel number={node.number} label={node.label} />
                    </label>
                    {node.children ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="absolute top-1 right-1 text-muted-foreground md:pointer-fine:top-0.5 md:landscape:top-0.5"
                        aria-expanded={openIds.has(node.id)}
                        aria-label={t("casesCaseFile_documentsLinkedToLabel", {
                          label: node.label,
                        })}
                        onClick={() => onFolderOpenChange(node.id, !openIds.has(node.id))}
                      >
                        {openIds.has(node.id) ? (
                          <ChevronUpIcon aria-hidden />
                        ) : (
                          <ChevronDownIcon aria-hidden />
                        )}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    {/* DET-12. The row's actions twice over: on a ⋮ at its right end,
                      where they can be seen (owner, Oct 26), and on right-click,
                      the menu key or a long press. Marking is the court's;
                      everyone with access to the case can download. */}
                    <div className="relative">
                      <ContextMenu>
                        <ContextMenuTrigger asChild>
                          <button
                            type="button"
                            aria-current={selectedId === node.id ? "page" : undefined}
                            /* CFL-03: a document with documents linked to it opens and shows
                             them; clicked again while open, it hides them. */
                            aria-expanded={node.children ? openIds.has(node.id) : undefined}
                            onClick={() => {
                              if (!node.children) return onSelect(node.id);
                              if (selectedId === node.id) {
                                onFolderOpenChange(node.id, !openIds.has(node.id));
                              } else {
                                onSelect(node.id);
                                onFolderOpenChange(node.id, true);
                              }
                            }}
                            className={cn(
                              rowClass,
                              depthPad[Math.min(depth, depthPad.length - 1)],
                              "pr-12",
                              selectedId === node.id && "bg-accent font-medium hover:bg-accent",
                            )}
                          >
                            <IndexLabel number={node.number} label={node.label} />
                            {node.children ? (
                              <>
                                <ChevronDownIcon
                                  className="pointer-events-none mt-0.5 size-4 shrink-0 text-muted-foreground group-aria-expanded/file-row:hidden"
                                  aria-hidden
                                />
                                <ChevronUpIcon
                                  className="pointer-events-none mt-0.5 hidden size-4 shrink-0 text-muted-foreground group-aria-expanded/file-row:inline"
                                  aria-hidden
                                />
                              </>
                            ) : null}
                          </button>
                        </ContextMenuTrigger>
                        <ContextMenuContent>
                          {evidence?.canMark(node.id) ? (
                            <>
                              <ContextMenuItem onSelect={() => evidence.onMark(node.id)}>
                                {t("casesCaseFile_markAsEvidence")}
                              </ContextMenuItem>
                              <ContextMenuSeparator />
                            </>
                          ) : evidence?.orderHref(node.id) ? (
                            <>
                              <ContextMenuItem asChild>
                                <Link href={evidence.orderHref(node.id) ?? ""}>
                                  {t("casesCaseFile_openTheOrder")}
                                </Link>
                              </ContextMenuItem>
                              <ContextMenuSeparator />
                            </>
                          ) : null}
                          <ContextMenuItem asChild>
                            <a href={node.href} download>
                              {t("casesCaseFile_download")}
                            </a>
                          </ContextMenuItem>
                        </ContextMenuContent>
                      </ContextMenu>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="absolute top-1 right-1 text-muted-foreground md:pointer-fine:top-0.5 md:landscape:top-0.5"
                            aria-label={t("casesCaseFile_actionsForLabel", { label: node.label })}
                          >
                            <EllipsisVerticalIcon aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-44">
                          {evidence?.canMark(node.id) ? (
                            <>
                              <DropdownMenuItem onSelect={() => evidence.onMark(node.id)}>
                                {t("casesCaseFile_markAsEvidence")}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                            </>
                          ) : evidence?.orderHref(node.id) ? (
                            <>
                              <DropdownMenuItem asChild>
                                <Link href={evidence.orderHref(node.id) ?? ""}>
                                  {t("casesCaseFile_openTheOrder")}
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                            </>
                          ) : null}
                          <DropdownMenuItem asChild>
                            <a href={node.href} download>
                              {t("casesCaseFile_download")}
                            </a>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </>
                )}
                {/* A document's stem down to the documents linked to it (owner, Dec 7). */}
                {openIds.has(node.id) && node.children?.length ? (
                  <BranchStem x={branchX(depth)} className={BRANCH_STEM_TOP} />
                ) : null}
              </div>
              {node.children ? (
                <CollapsibleContent className={COLLAPSE_MOTION}>
                  <CaseFileIndex
                    nodes={node.children}
                    selectedId={selectedId}
                    openIds={openIds}
                    onSelect={onSelect}
                    onFolderOpenChange={onFolderOpenChange}
                    evidence={evidence}
                    selection={selection}
                    depth={depth + 1}
                  />
                </CollapsibleContent>
              ) : null}
            </Collapsible>
          )}
          {/* After the row, so the line draws over its hover and selected fill. */}
          {depth > 0 ? (
            <BranchElbow
              x={branchX(depth - 1)}
              reach={branchReach(depth)}
              last={index === nodes.length - 1}
              elbowClassName={BRANCH_ELBOW}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Hairline on the shell, fill on the row — same split as Item + ItemSeparator. */
const rowShell = "py-1";

const rowClass =
  "group/file-row flex min-h-10 w-full min-w-0 items-start justify-between gap-2 rounded-lg py-2.5 text-left text-body-compact text-foreground outline-none hover:bg-surface-sunken focus-visible:ring-3 focus-visible:ring-ring/50 md:pointer-fine:min-h-8 md:pointer-fine:py-1.5 md:landscape:min-h-8 md:landscape:py-1.5";

/* Each level sits 24px in from the one above, so the branch's elbow runs 16px
   before it ends and its curve reads in full, as on the home filters (owner,
   Dec 2), at every level (owner, Dec 7). Numbers start at 8, 32, 56 and 80px. */
// ds-spacing-allow: the indents are the branch geometry (24px steps), not spacing rungs.
const depthPad = ["px-2", "pr-2 pl-8", "pr-2 pl-14", "pr-2 pl-20"] as const;
const DEPTH_STEP = 24;

/*
 * The branch lines from a row to the rows under it (owner, Dec 2: 5 joins 5.1,
 * 5.2 with the curved line the advocate home's filters use; Dec 7: 5.2 joins
 * 5.2.1 the same way). Measured off the row metrics above, so they move if
 * those do:
 * - x: the middle of the parent number's first digit (its start + 4px).
 * - reach: 4px short of the child's number, one step further in.
 * - the elbow drops to the middle of the item's first line: the shell's 4px,
 *   the row's top padding (10px under a finger, 6px on the desk) and half a
 *   20px line. The stem starts just under the folder number, 8px further down.
 */
const BRANCH_X = 12;
/** The stem's x under a row at `depth`. */
const branchX = (depth: number) => BRANCH_X + depth * DEPTH_STEP;
/** Where the elbow into a row at `depth` ends: a 16px run, 4px short of its number. */
const branchReach = (depth: number) => `${branchX(depth - 1) + 16}px`;
const BRANCH_ELBOW = "h-6 md:pointer-fine:h-5 md:landscape:h-5";
const BRANCH_STEM_TOP = "top-8 md:pointer-fine:top-7 md:landscape:top-7";

function scrollNodeIntoIndex(node: HTMLElement) {
  const viewport = node.closest("[data-slot=scroll-area-viewport]");
  const scroller = viewport instanceof HTMLElement ? viewport : node.closest("nav");
  if (!(scroller instanceof HTMLElement)) return;
  glideToTop(scroller, node);
}

/**
 * What to do with the ticked documents, in the filings list's floating selection bar's
 * grammar: the count and Clear on the left, the acts on the right. It rises when the
 * first document is ticked and sinks when none is, with the bottom sheets' travel and
 * curve; reduced motion keeps the fade only. Download is everyone's; Mark as evidence
 * only a seat that marks evidence.
 */
function CaseFileSelectBar({
  compact,
  count,
  error,
  busy,
  onClear,
  onDownload,
  onMark,
}: {
  /** In the side panel: the count and Clear on one line, the acts sharing the next. */
  compact: boolean;
  count: number;
  error: string | null;
  busy: boolean;
  onClear: () => void;
  onDownload: () => void;
  onMark?: () => void;
}) {
  const t = useTranslations();
  const shown = count > 0 || Boolean(error);
  /* On the desk the bar has one width, 26rem, whatever it says (owner, Dec 17): sized to
     its content, a long "can't be marked" message stretched it across the page. The
     message wraps instead, and the buttons share the width, so Download alone is as wide
     as the two side by side. */
  const download = (
    <Button
      type="button"
      variant={onMark ? "outline" : "default"}
      disabled={busy}
      onClick={onDownload}
      className="flex-1"
    >
      <DownloadIcon data-icon="inline-start" aria-hidden />
      {busy ? t("casesCaseFile_preparing") : t("casesCaseFile_download")}
    </Button>
  );
  const mark = onMark ? (
    <Button type="button" onClick={onMark} className="flex-1">
      {t("casesCaseFile_markAsEvidence")}
    </Button>
  ) : null;
  /* In the side panel's width both labels do not fit beside each other: with Mark as
     evidence there, Download keeps only its icon and Mark takes the rest of the line. */
  const compactDownload = onMark ? (
    <Button
      type="button"
      variant="outline"
      size="icon"
      disabled={busy}
      onClick={onDownload}
      aria-label={busy ? t("casesCaseFile_preparing") : t("casesCaseFile_download")}
    >
      <DownloadIcon aria-hidden />
    </Button>
  ) : (
    <Button type="button" disabled={busy} onClick={onDownload} className="flex-1">
      <DownloadIcon data-icon="inline-start" aria-hidden />
      {busy ? t("casesCaseFile_preparing") : t("casesCaseFile_download")}
    </Button>
  );
  return (
    <div
      role="region"
      aria-label={t("casesCaseFile_selectedDocuments")}
      inert={!shown || undefined}
      className={cn(
        "pointer-events-auto flex flex-col gap-2 rounded-xl border border-hairline bg-card px-4 py-3 shadow-modal transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-opacity",
        compact ? "gap-3" : "w-[min(100%,26rem)]",
        !shown &&
          "translate-y-[calc(100%+--spacing(8))] opacity-0 duration-200 motion-reduce:translate-y-0",
      )}
    >
      {error ? <FieldError role="alert">{error}</FieldError> : null}
      <div className={cn("flex flex-col gap-2", compact && "gap-3")}>
        <p
          className="flex items-center justify-between gap-x-3 text-body-compact text-muted-foreground"
          aria-live="polite"
        >
          <span className="tabular-nums">
            {t("casesCaseFile_countSelected", { count: String(count) })}
          </span>
          <Button variant="link" className="h-auto p-0 font-normal underline" onClick={onClear}>
            {t("casesCaseFile_clear")}
          </Button>
        </p>
        {compact ? (
          <div className="flex gap-2">
            {compactDownload}
            {mark}
          </div>
        ) : (
          <div className="flex gap-2">
            {download}
            {mark}
          </div>
        )}
      </div>
    </div>
  );
}

function IndexLabel({ number, label }: { number: string; label: string }) {
  return (
    <span className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 text-left">
      <span className="tabular-nums text-muted-foreground">{fileNumberLabel(number)}</span>
      <span className="min-w-0 whitespace-normal">{label}</span>
    </span>
  );
}

function DocumentViewSwitch({
  view,
  onViewChange,
}: {
  view: CaseFileView;
  onViewChange: (view: CaseFileView) => void;
}) {
  const t = useTranslations();
  return (
    <SegmentedControl
      type="single"
      size="compact"
      value={view}
      onValueChange={(next) => {
        if (next === "pdf" || next === "digital") onViewChange(next);
      }}
      className="shrink-0"
      aria-label={t("casesCaseFile_documentView")}
      aria-controls="case-file-document"
    >
      <SegmentedControlItem value="pdf">{t("casesCaseFile_pdf")}</SegmentedControlItem>
      <SegmentedControlItem value="digital">{t("casesCaseFile_digital")}</SegmentedControlItem>
    </SegmentedControl>
  );
}

/**
 * Both reads of the paper live in one grid cell and the inactive one is
 * hidden rather than unmounted. Tearing the iframe down hands the browser a
 * fresh PDF viewer on every toggle: the reader loses their page, and on a
 * quick switch back the frame can come up blank because the plugin is
 * rebuilt against a box that has not been laid out yet. `invisible` keeps
 * the box in flow, so the viewer is built once and only ever hidden.
 */
function DocumentPane({
  caseId,
  node,
  pane,
  view,
}: {
  caseId: string;
  node: CaseFileNode | undefined;
  pane: ComplaintPane | undefined;
  view: CaseFileView;
}) {
  const t = useTranslations();
  const leaf = node && !isCaseFileFolder(node) ? node : undefined;
  const src = leaf ? caseFilePdfSrc(leaf) : undefined;

  if (!leaf || !src) {
    return <NoDocumentSelected />;
  }

  return (
    <div
      id="case-file-document"
      className="grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-1 overflow-hidden"
    >
      <div
        className={cn(
          "col-start-1 row-start-1 min-h-0 min-w-0 overflow-hidden rounded-xl",
          DOCUMENT_GROUND,
          view === "pdf" ? "visible" : "invisible",
        )}
        aria-hidden={view === "pdf" ? undefined : true}
      >
        <CaseFilePdf src={src} title={leaf.label} />
      </div>

      {view === "digital" ? (
        <div className="col-start-1 row-start-1 flex min-h-0 min-w-0 flex-col">
          {pane ? (
            <DigitalRecord caseId={caseId} pane={pane} />
          ) : (
            <Empty className="min-h-0 flex-1 border border-dashed border-border bg-background">
              <EmptyHeader>
                <EmptyTitle className="text-body font-semibold">
                  {t("casesCaseFile_noDigitalRecord")}
                </EmptyTitle>
                <EmptyDescription>{t("casesCaseFile_noDigitalRecordIsFiledFor")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** A leaf with a page is one document inside its section's compiled file. */
function CaseFilePdf({ src, title }: { src: string; title: string }) {
  const { url, page } = parsePdfSrc(src);
  return (
    <PdfViewer
      key={src}
      src={url}
      title={title}
      pages={page ? { from: page, to: page } : undefined}
      className="size-full"
    />
  );
}

function NoDocumentSelected() {
  const t = useTranslations();
  return (
    <Empty id="case-file-document" className="min-h-0 flex-1 border border-dashed border-border">
      <EmptyHeader>
        <EmptyTitle className="text-body font-semibold">
          {t("casesCaseFile_noDocumentSelected")}
        </EmptyTitle>
        <EmptyDescription>{t("casesCaseFile_chooseAnItemFromTheCase")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
