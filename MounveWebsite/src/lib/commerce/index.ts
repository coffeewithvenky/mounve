import "server-only";
import { demoProvider } from "./demo";
import { createMounveProvider } from "./mounve";
import type { CommerceProvider } from "./types";

const origin = process.env.MOUNVE_API_ORIGIN?.trim();

// A real shop must never fall back to made-up prices and stock because of a missing setting.
if (!origin && process.env.NODE_ENV === "production" && process.env.MOUNVE_DEMO !== "true") {
  throw new Error("Set MOUNVE_API_ORIGIN, or MOUNVE_DEMO=true for a preview with placeholder products.");
}

export const commerce: CommerceProvider = origin
  ? createMounveProvider(
      origin,
      process.env.MOUNVE_MOVE_V_NECK_SLUG?.trim() || "move-v-neck",
      process.env.MOUNVE_MOVE_ROUND_NECK_SLUG?.trim() || "move-round-neck",
    )
  : demoProvider;

export * from "./types";
