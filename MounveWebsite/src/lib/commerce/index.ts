import "server-only";
import { demoProvider } from "./demo";
import { shopifyConfigured, shopifyProvider } from "./shopify";
import type { CommerceProvider } from "./types";

export const commerce: CommerceProvider = shopifyConfigured ? shopifyProvider : demoProvider;

export * from "./types";
