import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { commerce } from "@/lib/commerce";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default function CheckoutPage() {
  if (commerce.mode === "demo") redirect("/cart");
  return <CheckoutView />;
}
