"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container empty" style={{ minHeight: "50vh" }} role="alert">
      <h1 style={{ fontSize: "var(--fs-xl)" }}>Something went wrong.</h1>
      <p className="muted">Please try again in a moment.</p>
      <button type="button" className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
