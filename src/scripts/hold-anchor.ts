// Keep a link's target in place while the page above it is still growing.
//
// A link such as /articles/unusual-nights-out-london/#neon-painting scrolls once, then the
// adverts and ticket widgets above the target load and push it down the page. This puts the
// target back each time the page changes height, until the reader scrolls, taps or types,
// or HOLD_MS has passed.

const HOLD_MS = 20_000;
/** A smooth scroll to the target is left to finish before anything is corrected. */
const SETTLE_MS = 150;
/** What tells us the reader has taken over. */
const BY_READER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

let release: (() => void) | null = null;

function targetOf(hash: string): HTMLElement | null {
  if (hash.length < 2) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null; // a stray % in the address
  }
}

/** How far the target is from where the browser would put it. */
function drift(el: HTMLElement): number {
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  return el.getBoundingClientRect().top - padding - margin;
}

function hold(el: HTMLElement) {
  release?.();

  let timer = 0;
  let settledHeight = -1;
  const correct = () => {
    const height = document.documentElement.scrollHeight;
    if (Math.abs(drift(el)) > 2) {
      // Off target although the page hasn't grown: the reader moved it in a way that fires
      // none of BY_READER, such as a scrollbar. At the foot of the page it can't go further.
      const atFoot = scrollY + innerHeight >= height - 2;
      if (height === settledHeight && !atFoot) return stop();
      el.scrollIntoView({ block: "start", behavior: "instant" });
    }
    settledHeight = height;
  };
  const settle = () => {
    clearTimeout(timer);
    timer = window.setTimeout(correct, SETTLE_MS);
  };

  const grown = new ResizeObserver(settle);
  grown.observe(document.body);
  // Each scroll event puts the correction off, so it runs once the page is still.
  addEventListener("scroll", settle, { passive: true });

  const stop = () => {
    clearTimeout(timer);
    clearTimeout(expiry);
    grown.disconnect();
    removeEventListener("scroll", settle);
    for (const type of BY_READER) removeEventListener(type, stop, true);
    release = null;
  };
  const expiry = window.setTimeout(stop, HOLD_MS);
  for (const type of BY_READER) addEventListener(type, stop, { capture: true, passive: true });
  release = stop;
  settle();
}

function holdHash() {
  const el = targetOf(location.hash);
  if (el) hold(el);
}

// Back, forward and reload return the reader to where they were, so leave those alone.
const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
if (!visit || visit.type === "navigate") holdHash();

// A click is used rather than hashchange: it also catches a second click on the same link,
// and it ignores the back button.
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href*='#']");
  if (!link || link.target === "_blank") return;
  if (link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search) return;
  const el = targetOf(link.hash);
  if (el) hold(el);
});
