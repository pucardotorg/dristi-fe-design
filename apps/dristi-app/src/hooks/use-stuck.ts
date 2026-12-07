"use client";

import { useSyncExternalStore, type RefObject } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

/**
 * Whether a `position: sticky` element is held at its pinned offset, with the
 * page scrolled under it. False while it still rides with the page, where it
 * isn't sticky (its `top` is `auto`), and on the server.
 */
export function useStuck(ref: RefObject<HTMLElement | null>): boolean {
  return useSyncExternalStore(
    subscribe,
    () => {
      const node = ref.current;
      if (!node || window.scrollY === 0) return false;
      const top = Number.parseFloat(getComputedStyle(node).top);
      /* Half a pixel of slack: the browser can rest a stuck box at a fraction. */
      return Number.isFinite(top) && node.getBoundingClientRect().top <= top + 0.5;
    },
    () => false,
  );
}
