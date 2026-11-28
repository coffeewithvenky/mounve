/**
 * Ambient colour pairs for each section tone. Sections opt in with
 * `data-tone="<name>"`; LivingGradient cross-fades to the active tone.
 * Kept separate from commerce state on purpose.
 */
export const TONES = {
  ivory: ["#efe2d6", "#e5e1d4", "#f5e2d3"],
  blush: ["#e8d3d0", "#c9d0bd", "#f5e2d3"],
  "blush-taupe": ["#e8d3d0", "#d8c8b6", "#efe2d6"],
  "blush-sage": ["#e8d3d0", "#c9d0bd", "#e4e6da"],
  calm: ["#efe6dc", "#e9e6dc", "#f3e9df"],
  "sage-warm": ["#d6dccb", "#e8d3d0", "#f5e2d3"],
} as const;

export type Tone = keyof typeof TONES;
