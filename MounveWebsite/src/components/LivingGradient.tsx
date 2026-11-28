"use client";

import { useEffect, useRef } from "react";
import { TONES, type Tone } from "@/lib/tones";

/**
 * The Mounve ambient canvas. Decorative only (aria-hidden, pointer-events: none).
 *
 * - Pointer glow: desktop fine pointers only, never under reduced motion.
 *   pointermove only records a target; a rAF loop eases toward it and stops
 *   itself once settled. Writes CSS variables directly, so there are no React renders.
 * - Section tones: an IntersectionObserver reads `data-tone` from sections
 *   and sets --amb-a/b/c, which cross-fade via registered @property.
 *   Works on every device because it is scroll-driven, not pointer-driven.
 */

const EASE = 0.085;

export function LivingGradient() {
  const rootRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const glow = glowRef.current;
    if (!root || !glow) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 768px)");

    /* ---- Section tones (all devices) ---- */
    const applyTone = (tone: string | undefined) => {
      const colours = tone && tone in TONES ? TONES[tone as Tone] : TONES.blush;
      root.style.setProperty("--amb-a", colours[0]);
      root.style.setProperty("--amb-b", colours[1]);
      root.style.setProperty("--amb-c", colours[2]);
    };
    const observeSections = () => {
      const sections = document.querySelectorAll<HTMLElement>("[data-tone]");
      if (!sections.length) {
        applyTone(undefined);
        return null;
      }
      const io = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
          if (visible) applyTone((visible.target as HTMLElement).dataset.tone);
        },
        // A band through the middle of the viewport decides the active tone.
        { rootMargin: "-40% 0px -40% 0px", threshold: [0, 0.01] },
      );
      sections.forEach((s) => io.observe(s));
      return io;
    };
    let io = observeSections();
    // Re-scan when client navigation swaps the page content.
    const mo = new MutationObserver(() => {
      io?.disconnect();
      io = observeSections();
    });
    const main = document.getElementById("main");
    if (main) mo.observe(main, { childList: true });

    /* ---- Pointer glow (desktop only) ---- */
    let raf = 0;
    let tx = window.innerWidth * 0.7;
    let ty = window.innerHeight * 0.3;
    let cx = tx;
    let cy = ty;

    const frame = () => {
      cx += (tx - cx) * EASE;
      cy += (ty - cy) * EASE;
      glow.style.setProperty("--gx", `${cx.toFixed(1)}px`);
      glow.style.setProperty("--gy", `${cy.toFixed(1)}px`);
      raf = Math.abs(tx - cx) > 0.4 || Math.abs(ty - cy) > 0.4 ? requestAnimationFrame(frame) : 0;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX;
      ty = e.clientY;
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => {
      if (document.hidden && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const syncPointer = () => {
      const enable = finePointer.matches && !reduce.matches;
      root.dataset.pointer = enable ? "on" : "off";
      window.removeEventListener("pointermove", onMove);
      if (enable) {
        glow.style.setProperty("--gx", `${cx}px`);
        glow.style.setProperty("--gy", `${cy}px`);
        window.addEventListener("pointermove", onMove, { passive: true });
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    syncPointer();
    reduce.addEventListener("change", syncPointer);
    finePointer.addEventListener("change", syncPointer);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      io?.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      reduce.removeEventListener("change", syncPointer);
      finePointer.removeEventListener("change", syncPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={rootRef} className="living-gradient" aria-hidden="true" data-pointer="off">
      <div className="living-gradient__fields" />
      <div ref={glowRef} className="living-gradient__glow" />
    </div>
  );
}
