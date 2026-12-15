import { useRef, useState, useEffect } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { WORKS } from "../../data/media";
import { loadWorksOrb, loadedWorksOrb } from "../../lib/preload";

export default function WorksPanel({ open = false, onVisibleChange }) {
  const orbRef = useRef(null);
  const exitTween = useRef(null);
  const [visible, setVisible] = useState(false);
  // Normally already fetched during the intro (see lib/preload), so this is
  // set from the first render and the orb mounts the moment Works opens.
  const [WorksOrb, setWorksOrb] = useState(loadedWorksOrb);

  // Cold-cache fallback: fetch it on open; the fade-in waits for it.
  useEffect(() => {
    if (WorksOrb || !open) return;
    let alive = true;
    loadWorksOrb().then(
      // Wrapped: a bare component would be taken as a state updater.
      (module) => alive && setWorksOrb(() => module.default),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [open, WorksOrb]);

  useEffect(() => {
    if (open) {
      // Re-opened mid-fade: keep it mounted, the entrance tween takes over.
      exitTween.current?.kill();
      exitTween.current = null;
      setVisible(true);
    } else if (visible && !exitTween.current) {
      if (!orbRef.current) {
        setVisible(false);
        return;
      }
      exitTween.current = gsap.to(orbRef.current, {
        opacity: 0,
        duration: 0.45,
        ease: "power2.inOut",
        overwrite: true, // stops an entrance still running
        onComplete: () => {
          exitTween.current = null;
          setVisible(false);
        },
      });
    }
  }, [open]);

  // Lets the page know when the orb is really gone, not just when it was
  // asked to close - the exit fade runs on after that.
  useEffect(() => {
    onVisibleChange?.(visible);
  }, [visible, onVisibleChange]);

  useGSAP(
    () => {
      if (!orbRef.current || !open || !WorksOrb) return;
      gsap.fromTo(
        orbRef.current,
        { opacity: 0 },
        {
          opacity: 1,
          duration: 0.9,
          ease: "power2.out",
          clearProps: "opacity",
        },
      );
    },
    { dependencies: [open, visible, WorksOrb] },
  );

  if (!visible) return null;

  return <div ref={orbRef}>{WorksOrb && <WorksOrb works={WORKS} />}</div>;
}
