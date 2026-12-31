"use client";

import * as React from "react";
import { ArrowDownIcon, ArrowUpIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Documents in the order they are to be numbered (evidence-marking `EVM-14`). Up and down
 * buttons rather than a drag, so it works the same by touch, mouse and keyboard; the
 * button pressed keeps the focus as its row moves, and the move is said aloud.
 *
 * Shared by Mark as evidence in the case file and by the order item it becomes.
 */
export function ArrangeDocuments({
  documents,
  labelledBy,
  disabled = false,
  onChange,
  removable = false,
}: {
  documents: readonly { id: string; name: string }[];
  labelledBy: string;
  disabled?: boolean;
  onChange: (ids: string[]) => void;
  removable?: boolean;
}) {
  const t = useTranslations();
  const [said, setSaid] = React.useState("");
  const ids = documents.map((document) => document.id);

  function move(from: number, to: number) {
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
    setSaid(
      t("arrangeDocuments_movedTo", {
        name: documents[from].name,
        position: String(to + 1),
        count: String(ids.length),
      }),
    );
  }

  return (
    <>
      <ol
        aria-labelledby={labelledBy}
        className="flex min-w-0 flex-col divide-y divide-hairline rounded-xl border border-hairline bg-card"
      >
        {documents.map((document, index) => (
          <li key={document.id} className="flex min-h-12 min-w-0 items-center gap-2 py-1 pr-1 pl-3">
            <span className="w-5 shrink-0 text-body-compact tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            <span className="min-w-0 flex-1 text-body-compact break-words">{document.name}</span>
            {disabled ? null : (
              <span className="flex shrink-0 items-center">
                {documents.length > 1 ? (
                  <>
                    <MoveButton
                      label={t("arrangeDocuments_moveUp", { name: document.name })}
                      atEnd={index === 0}
                      onClick={() => move(index, index - 1)}
                    >
                      <ArrowUpIcon aria-hidden />
                    </MoveButton>
                    <MoveButton
                      label={t("arrangeDocuments_moveDown", { name: document.name })}
                      atEnd={index === documents.length - 1}
                      onClick={() => move(index, index + 1)}
                    >
                      <ArrowDownIcon aria-hidden />
                    </MoveButton>
                  </>
                ) : null}
                {removable ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground"
                    aria-label={t("arrangeDocuments_remove", { name: document.name })}
                    onClick={() => onChange(ids.filter((id) => id !== document.id))}
                  >
                    <XIcon aria-hidden />
                  </Button>
                ) : null}
              </span>
            )}
          </li>
        ))}
      </ol>
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
    </>
  );
}

/** `aria-disabled`, not `disabled`, at the list's ends: a disabled button would drop the focus. */
function MoveButton({
  label,
  atEnd,
  onClick,
  children,
}: {
  label: string;
  atEnd: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-disabled={atEnd || undefined}
      className={cn(
        "text-muted-foreground",
        atEnd && "cursor-default opacity-40 hover:bg-transparent",
      )}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
