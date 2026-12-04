import "server-only";
import { demoProvider } from "./demo";
import { createSavenkeyProvider } from "./savenkey";
import type { CommerceProvider } from "./types";

const origin = process.env.MOUNVE_API_ORIGIN?.trim();
export const commerce: CommerceProvider = origin
  ? createSavenkeyProvider(
    origin,
    process.env.MOUNVE_MOVE_V_NECK_SLUG?.trim() || "move-v-neck",
    process.env.MOUNVE_MOVE_ROUND_NECK_SLUG?.trim() || "move-round-neck",
  )
  : demoProvider;

export * from "./types";
