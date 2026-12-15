import { ABOUT_PHOTOS, WORKS, SCRIPT_SRC } from "../data/media";
import { MOBILE_BREAKPOINT } from "../hooks/useIsMobile";

// src -> Promise<HTMLImageElement | null>. Holding the element keeps its
// decoded bitmap warm, so an <img> or texture made from it later paints at
// once instead of popping in a frame or two after the rest of the page.
const images = new Map();

/** Fetches and decodes an image once; later calls share the same promise. */
export function loadImage(src) {
  let pending = images.get(src);
  if (!pending) {
    pending = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
      img.decode().then(
        () => resolve(img),
        // A broken file must never hold the site up: callers treat null as
        // "show what you have".
        () => resolve(null),
      );
    });
    images.set(src, pending);
  }
  return pending;
}

let worksOrb = null;
let worksOrbComponent = null;
/** The Works orb chunk (three.js included), fetched once. */
export function loadWorksOrb() {
  worksOrb ??= import("../pages/works/WorksOrb").then(
    (module) => {
      worksOrbComponent = module.default;
      return module;
    },
    (error) => {
      worksOrb = null; // let the next call try again
      throw error;
    },
  );
  return worksOrb;
}

/**
 * The orb component if its chunk is already in, else null. Read synchronously
 * so Works can render it on the same frame it opens: going through
 * React.lazy instead holds the first reveal back ~300ms even when the code is
 * already loaded, and the fade-in ran on an empty box in the meantime.
 */
export function loadedWorksOrb() {
  return worksOrbComponent;
}

// Past this the intro stops waiting; anything still loading keeps going in
// the background, and the panels wait for their own images on open.
const PRELOAD_TIMEOUT_MS = 6000;
let site = null;

/**
 * Everything a visitor can reach: fonts, every photo, the orb's code.
 * Started from main.tsx before React mounts, so it overlaps the whole intro.
 */
export function preloadSite() {
  if (site) return site;

  const isMobile = window.matchMedia(
    `(max-width: ${MOBILE_BREAKPOINT}px)`,
  ).matches;
  const sources = new Set([
    isMobile ? SCRIPT_SRC.mobile : SCRIPT_SRC.desktop,
    ...ABOUT_PHOTOS.map((photo) => photo.src),
    ...WORKS.map((work) => work.image),
  ]);

  const everything = Promise.all([
    document.fonts?.ready,
    loadWorksOrb(),
    ...[...sources].map(loadImage),
  ]).then(
    () => {},
    () => {}, // a failed chunk is fetched again when Works opens
  );

  site = Promise.race([
    everything,
    new Promise((resolve) => setTimeout(resolve, PRELOAD_TIMEOUT_MS)),
  ]);
  return site;
}
