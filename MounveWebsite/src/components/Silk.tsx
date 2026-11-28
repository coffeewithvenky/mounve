import { useId } from "react";

/**
 * Sheer "silk" waves that straddle a section boundary, recreating the flowing
 * fabric edges of the homepage draft. Translucent layers only (no solid fill),
 * and the whole SVG is feathered top and bottom in CSS, so it melts into
 * whatever colour sits behind it. Decorative: aria-hidden, never interactive.
 */
const TONES = {
  blush: ["#f3e2dc", "#e7c9c4", "#f6ebe4"],
  sage: ["#eef0e6", "#d3d9c6", "#ead6d1"],
  ivory: ["#f8f2ea", "#ece0d3", "#f3e7e0"],
} as const;

export function Silk({ tone = "blush", flip = false }: { tone?: keyof typeof TONES; flip?: boolean }) {
  const id = useId().replace(/:/g, "");
  const [a, b, c] = TONES[tone];
  return (
    <svg
      className={`silk${flip ? " silk--flip" : ""}`}
      viewBox="0 0 1440 260"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor={a} stopOpacity="0.2" />
          <stop offset="0.5" stopColor={b} stopOpacity="0.7" />
          <stop offset="1" stopColor={c} stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="1" y1="0" x2="0" y2="0.5">
          <stop offset="0" stopColor={b} stopOpacity="0.55" />
          <stop offset="1" stopColor={a} stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0.8" />
          <stop offset="0.75" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Back fold */}
      <path d="M0 120 C 260 50, 540 60, 780 120 S 1250 190, 1440 100 L1440 260 L0 260 Z" fill={`url(#${id}-b)`} />
      {/* Main fold */}
      <path d="M0 150 C 300 90, 580 120, 840 150 S 1270 150, 1440 125 L1440 260 L0 260 Z" fill={`url(#${id}-a)`} />
      {/* Highlight along the main fold's crest */}
      <path d="M0 149 C 300 89, 580 119, 840 149 S 1270 149, 1440 124" fill="none" stroke={`url(#${id}-shine)`} strokeWidth="2" />
      {/* Front fold, very sheer */}
      <path d="M0 190 C 380 150, 720 185, 1000 185 S 1330 165, 1440 160 L1440 260 L0 260 Z" fill={`url(#${id}-a)`} opacity="0.5" />
    </svg>
  );
}
