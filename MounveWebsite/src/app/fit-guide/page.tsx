import type { Metadata } from "next";
import Link from "next/link";
import { SizeGuideTable } from "@/components/product/SizeGuideTable";

export const metadata: Metadata = {
  title: "Fit Guide",
  description: "How Mounve tees are sized and how to find your fit.",
  alternates: { canonical: "/fit-guide" },
};

export default function FitGuidePage() {
  return (
    <div className="container">
      <header className="page-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          Fit guide
        </p>
        <h1>Find your fit.</h1>
        <p className="lede">Measure yourself, compare with the chart, and choose the size that matches.</p>
      </header>
      <div className="prose">
        <SizeGuideTable />
        <h2>Between sizes?</h2>
        <p>
          Each product page lists the sizes in stock for every colour. If you&apos;re unsure, our team can help.{" "}
          <Link href="/contact" className="textlink">
            Contact us
          </Link>
        </p>
      </div>
    </div>
  );
}
