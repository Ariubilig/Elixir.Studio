// Every image the site shows, in one place, so the preloader can fetch and
// decode them all while the intro phrases play.

// About column, top to bottom. width/height are the files' intrinsic size:
// they reserve each photo's box before it paints, so the column never reflows.
export const ABOUT_PHOTOS = [
  { src: "/IMG.webp", width: 460, height: 307 },
  { src: "/IMG2.webp", width: 460, height: 345 },
];

// Each work is one tile on the Works orb, repeated round it until it is full.
// Covers live in /public/works: cropped to the tile's 7:5 and capped at
// 980x700 WebP, so the whole set is ~250KB and preloads during the intro.
export const WORKS = [
  { title: "Emira - CHI", image: "/works/emira-chi.webp" },
  { title: "Emira ft Esui - Setgel", image: "/works/emira-setgel.webp" },
  { title: "Emira - 7AM", image: "/works/emira-7am.webp" },
  { title: "Emira ft Noel - Paradise", image: "/works/emira-paradise.webp" },
  {
    title: "Bellatrix ft Emira - Cham Tai",
    image: "/works/bellatrix-cham-tai.webp",
  },
  { title: "Emira - All the time", image: "/works/emira-all-the-time.webp" },
  { title: "Noel - Waves", image: "/works/noel-waves.webp" },
  {
    title: "Emira ft Noel Bellatrix - Untitled",
    image: "/works/emira-untitled.webp",
  },
  { title: "Emira ft Bellatrix - Tsas", image: "/works/emira-tsas.webp" },
];

// The landing script; mobile gets its own export (see Script.jsx).
export const SCRIPT_SRC = {
  desktop: "/script.svg",
  mobile: "/script-mobile.svg",
};
