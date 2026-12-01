"use client";

import * as React from "react";

/** The key this hook marks its history entry with. */
const KEY = "filingBackGuard";

/**
 * The entry this hook pushed, by a token of its own rather than a plain flag: Next.js can
 * copy `history.state` onto other entries, and only an entry carrying the current token is
 * ours (the same reasoning as `useBackCloses` in `components/chrome/flow-window.ts`).
 */
let ownedToken: string | null = null;
/** Mounted guards, so React's development double mount keeps one entry, not two. */
let guards = 0;

function isOurEntry(): boolean {
  return ownedToken !== null && window.history.state?.[KEY] === ownedToken;
}

/**
 * The browser's back button asks before it leaves, the way the screen's own Back does.
 *
 * While `active`, one extra history entry stands in front of the page. Back pops it, and
 * `onBack` decides: call `leave()` (now, or once something async has finished) to really
 * go back to wherever the person came from; don't call it to stay. The entry is put back
 * at once, so a second Back while a question is open is caught too.
 *
 * Unlike `useBackCloses` (a dialog over a page that stays), this guards the page itself:
 * leaving goes back past the page, not just past the entry.
 */
export function useBrowserBackGuard(active: boolean, onBack: (leave: () => void) => void) {
  const onBackRef = React.useRef(onBack);
  React.useEffect(() => {
    onBackRef.current = onBack;
  });

  React.useEffect(() => {
    if (!active) return;
    guards += 1;
    let leaving = false;
    const stand = () => {
      if (leaving || isOurEntry()) return;
      ownedToken = `back-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.history.pushState({ [KEY]: ownedToken }, "");
    };
    const leave = () => {
      if (leaving) return;
      leaving = true;
      // Past our entry too when it is back in place, so one Back means one page.
      if (isOurEntry()) window.history.go(-2);
      else window.history.back();
    };
    stand();

    const onPop = () => {
      // Our own way out, or a flow window above our entry closing: ours still stands.
      if (leaving || isOurEntry()) return;
      onBackRef.current(leave);
      // After Next.js has handled the pop, so the entry lands on top of the page's own.
      window.setTimeout(stand, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      guards -= 1;
      window.removeEventListener("popstate", onPop);
      // The entry is left where it is: the page is going away by a link, which has put a
      // new entry on top already, and stepping back here would undo that navigation.
      window.setTimeout(() => {
        if (guards === 0) ownedToken = null;
      }, 0);
    };
  }, [active]);
}
