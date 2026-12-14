import type * as React from "react";
import { DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type DownloadPdfButtonProps = {
  onDownload: () => void;
  /** The file is being fetched: the button waits, and says so to assistive tech. */
  downloading: boolean;
  children: React.ReactNode;
} & Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className">;

/** The complaint PDF's download action (`useComplaintPdfDownload`), wherever it shows. */
export function DownloadPdfButton({
  onDownload,
  downloading,
  children,
  variant = "outline",
  size,
  className,
}: DownloadPdfButtonProps) {
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      disabled={downloading}
      aria-busy={downloading || undefined}
      onClick={onDownload}
    >
      {downloading ? (
        <Spinner data-icon="inline-start" aria-hidden />
      ) : (
        <DownloadIcon data-icon="inline-start" aria-hidden />
      )}
      {children}
    </Button>
  );
}
