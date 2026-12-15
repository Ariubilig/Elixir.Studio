import { useRef, useState, useEffect } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { ABOUT_PHOTOS } from "../../data/media";
import { loadImage } from "../../lib/preload";
import "./AboutPanel.css";

// Blank lines below are real empty lines in the rendered copy — the block is
// `white-space: pre-wrap`, so the gap is one line-height, never a margin.
const INTRO = `A creative studio with no limits.
Founded in 2024 by crazy friends with a spark in their eyes and no intention of playing it safe. We experiment, we create, we break things, and we turn whatever comes out into music.

Based in Ulaanbaatar, Mongolia — creating meaningful digital experiences and music that reach far beyond where we started.`;

const TEAM = `A creative studio with no limits.
Founded in 2024 by crazy friends with a spark in their eyes and no intention of playing it safe. We experiment, we create, we break things, and we turn whatever comes out into music.

М. Амар
Э.  Ариунбилиг
Д. Буянравжих
Б. Итгэлбаяр
А. Тэмүүгэн
А. Шинэсанаа`;

// Photo, copy, photo, copy — the order the stagger reveals them in.
const BLOCKS = [
  { photo: ABOUT_PHOTOS[0] },
  { text: INTRO },
  { photo: ABOUT_PHOTOS[1] },
  { text: TEAM },
];

// On a cold cache the column still opens after this, photos or not.
const PHOTO_WAIT_MS = 1200;

export default function AboutPanel({ open = false, onVisibleChange }) {
  const panelRef = useRef(null);
  const exitTween = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      // Re-opened mid-fade: keep it mounted, the entrance takes over.
      exitTween.current?.kill();
      exitTween.current = null;
      setVisible(true);
    } else if (visible && !exitTween.current) {
      const panel = panelRef.current;
      const blocks = panel?.querySelectorAll(".about-panel__block");
      if (!blocks?.length) {
        setVisible(false);
        return;
      }
      gsap.killTweensOf(blocks); // an entrance may still be running
      // The blocks lift away top first, and the column's own solid
      // background fades with them — fading only the blocks left that
      // background standing until unmount, which then popped off.
      exitTween.current = gsap
        .timeline({
          onComplete: () => {
            exitTween.current = null;
            setVisible(false);
          },
        })
        .to(
          blocks,
          {
            opacity: 0,
            y: -12,
            duration: 0.35,
            stagger: 0.04,
            ease: "power2.in",
          },
          0,
        )
        .to(panel, { opacity: 0, duration: 0.3, ease: "power1.in" }, 0.15);
    }
  }, [open]);

  // Lets the page know when the column is really gone, so the next panel
  // only starts once this one has fully faded.
  useEffect(() => {
    onVisibleChange?.(visible);
  }, [visible, onVisibleChange]);

  useGSAP(
    (_, contextSafe) => {
      if (!panelRef.current || !open) return;
      const blocks = gsap.utils.toArray(".about-panel__block");
      // Back from an interrupted exit, the column itself may be part-faded.
      gsap.set(panelRef.current, { clearProps: "opacity" });
      // Hidden first, then revealed only once the photos can paint: otherwise
      // the copy lands on time and the photos pop in late, which reads as the
      // column filling middle-out instead of top to bottom.
      gsap.set(blocks, { opacity: 0, y: 10 });

      const reveal = contextSafe(() => {
        gsap.to(blocks, {
          opacity: 1,
          y: 0,
          duration: 0.6,
          stagger: 0.14,
          ease: "power3.out",
          clearProps: "all",
        });
      });

      let cancelled = false;
      // Preloaded during the intro, so this normally settles at once.
      Promise.race([
        Promise.all(ABOUT_PHOTOS.map((photo) => loadImage(photo.src))),
        new Promise((resolve) => setTimeout(resolve, PHOTO_WAIT_MS)),
      ]).then(() => {
        // Closed again before the photos landed: the exit owns the blocks.
        if (!cancelled && !exitTween.current) reveal();
      });
      return () => {
        cancelled = true;
      };
    },
    { scope: panelRef, dependencies: [open, visible] },
  );

  if (!visible) return null;

  return (
    <aside ref={panelRef} className="about-panel">
      {BLOCKS.map((block, i) =>
        block.photo ? (
          <div key={i} className="about-panel__block">
            <img
              src={block.photo.src}
              className="about-panel__photo"
              width={block.photo.width}
              height={block.photo.height}
              alt=""
            />
          </div>
        ) : (
          <div key={i} className="about-panel__block about-panel__text">
            {block.text}
          </div>
        ),
      )}
    </aside>
  );
}
