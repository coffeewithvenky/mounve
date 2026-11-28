"use client";

import { useEffect, useRef } from "react";
import { rhyme } from "@/content/brand";

const TICKS = Array.from({ length: 101 }, (_, i) => i);
const LAST = rhyme.length - 1;
/** Pages that barely scroll would rush through the whole rhyme, so the tape stays hidden there. */
const MIN_SCROLL_VIEWPORTS = 1.5;
/** Peak opacity of the vertical lines. */
const LINE_OPACITY = 0.8;
/** How much faster than the pointer the lines glide past it (1 = pinned to the tape). */
const PARALLAX = 1.6;
const EASE = 0.12;
/** Ticks within this many ticks of the pointer take part in the wave. */
const WAVE_RADIUS = 14;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const tickKind = (i: number) => (i % 10 === 0 ? "major" : i % 5 === 0 ? "mid" : "minor");
const BASE_OPACITY = { major: 0.46, mid: 0.34, minor: 0.22 } as const;

/**
 * Measuring tape that carries the MOUNVE rhyme. The six lines drift past a
 * hairline pointer at their own speed (parallax) and fade in and out
 * continuously. The tick bars ripple like a wave around the pointer: the ripple
 * travels along the tape as you scroll, swells with scroll speed and settles
 * when you stop. The text is vertical and lives in the page margin, so it never
 * overlaps content. Decorative, hidden from assistive tech; native scrolling is
 * untouched. Mouse users can click or drag the tape.
 */
export function ScrollTape() {
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const lines = useRef<(HTMLSpanElement | null)[]>([]);
  const ticks = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const el = root.current;
    const pointerEl = pointer.current;
    if (!el || !pointerEl) return;
    const html = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    let tick = 6;
    let waveScale = 1;
    const halves: number[] = [];
    let target = 0;
    let current = 0;
    let raf = 0;

    const render = (p: number, energy: number) => {
      const h = tick * 100;
      const pointerY = p * h;
      pointerEl.style.transform = `translateY(${pointerY}px)`;

      // With reduced motion the lines stay anchored to the tape and only fade.
      const k = reduced.matches ? h : h * PARALLAX;
      const step = k / LAST;
      lines.current.forEach((line, i) => {
        if (!line) return;
        const raw = pointerY + (i / LAST - p) * k;
        const d = Math.abs(raw - pointerY) / step;
        const fade = 1 - smoothstep(0.15, 0.7, d);
        const opacity = fade * LINE_OPACITY;
        // Keep each line's top below the tape's start so it never slides under the sticky header.
        const y = Math.max(raw, halves[i] ?? 0);
        line.style.opacity = opacity.toFixed(3);
        line.style.transform = `translate3d(${((1 - fade) * 8).toFixed(2)}px, calc(${y.toFixed(1)}px - 50%), 0)`;
      });

      // The wave: a ripple that travels with scroll, strongest at the pointer, bigger while scrolling fast.
      ticks.current.forEach((t, i) => {
        if (!t) return;
        const dist = (i - p * 100) / WAVE_RADIUS;
        const env = Math.exp(-dist * dist);
        const wave = 0.5 + 0.5 * Math.sin(i * 0.5 - p * 80);
        const offset = reduced.matches ? 0 : waveScale * env * (3 + (2 + 5 * energy) * wave);
        t.style.transform = `translateX(${(-offset).toFixed(2)}px)`;
        t.style.opacity = Math.min(0.9, BASE_OPACITY[tickKind(i)] + env * (0.18 + 0.2 * energy)).toFixed(3);
      });
    };

    const frame = () => {
      raf = 0;
      const gap = target - current;
      const energy = reduced.matches ? 0 : Math.min(1, Math.abs(gap) * 40);
      current = reduced.matches ? target : current + gap * EASE;
      if (Math.abs(target - current) < 0.0004) current = target;
      render(current, current === target ? 0 : energy);
      if (current !== target) raf = requestAnimationFrame(frame);
    };

    const sync = () => {
      const max = html.scrollHeight - window.innerHeight;
      if (max < window.innerHeight * MIN_SCROLL_VIEWPORTS) {
        el.hidden = true;
        html.classList.remove("has-tape");
        return;
      }
      el.hidden = false;
      html.classList.add("has-tape");
      target = Math.min(1, Math.max(0, window.scrollY / max));
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const measure = () => {
      const header = parseFloat(getComputedStyle(html).getPropertyValue("--header-h")) || 64;
      tick = Math.max(3, Math.min(10, Math.floor((window.innerHeight - header - 40) / 100)));
      el.style.setProperty("--tick", `${tick}px`);
      waveScale = parseFloat(getComputedStyle(el).getPropertyValue("--wave")) || 1;
      sync();
    };

    const scrollToY = (clientY: number) => {
      const rect = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (clientY - rect.top) / (tick * 100)));
      window.scrollTo({ top: p * (html.scrollHeight - window.innerHeight), behavior: "instant" });
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      el.setPointerCapture(e.pointerId);
      el.dataset.dragging = "true";
      scrollToY(e.clientY);
    };
    const onMove = (e: PointerEvent) => {
      if (el.dataset.dragging === "true") scrollToY(e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      delete el.dataset.dragging;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };

    measure();
    current = target;
    render(current, 0);
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", measure);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    const ro = new ResizeObserver(sync);
    ro.observe(document.body);
    const lineRo = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const i = lines.current.indexOf(entry.target as HTMLSpanElement);
        if (i >= 0) halves[i] = entry.contentRect.height / 2;
      }
      render(current, 0);
    });
    lines.current.forEach((line) => line && lineRo.observe(line));

    return () => {
      if (raf) cancelAnimationFrame(raf);
      html.classList.remove("has-tape");
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", measure);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      ro.disconnect();
      lineRo.disconnect();
    };
  }, []);

  return (
    <div ref={root} className="scrolltape" aria-hidden="true" hidden>
      <div className="scrolltape__track">
        <div className="scrolltape__strip">
          {TICKS.map((i) => (
            <span
              key={i}
              ref={(node) => {
                ticks.current[i] = node;
              }}
              className={`scrolltape__tick scrolltape__tick--${tickKind(i)}`}
              style={{ top: `calc(var(--tick) * ${i})` }}
            />
          ))}
        </div>
        {rhyme.map((r, i) => (
          <span
            key={r.line}
            ref={(node) => {
              lines.current[i] = node;
            }}
            className="scrolltape__line"
          >
            <b>{r.line.charAt(0)}</b>
            {r.line.slice(1)}
          </span>
        ))}
        <div ref={pointer} className="scrolltape__pointer" />
      </div>
    </div>
  );
}
