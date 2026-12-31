/**
 * Hand a file the app holds to the browser as a download, under `fileName`.
 *
 * The link is attached while it is clicked (Firefox ignores a detached one), and the object
 * URL is let go a moment later rather than at once, so the browser has started reading it.
 */
export function saveBlob(blob: Blob, fileName: string): void {
  if (typeof window === "undefined") return;
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  window.document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
