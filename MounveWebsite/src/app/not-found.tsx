import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container empty" style={{ minHeight: "50vh" }}>
      <h1 style={{ fontSize: "var(--fs-xl)" }}>We couldn&apos;t find that page.</h1>
      <Link href="/collections/all" className="btn">
        Shop all
      </Link>
    </div>
  );
}
