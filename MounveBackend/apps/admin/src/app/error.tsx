"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="entry">
      <h1>This page stopped working</h1>
      <p>Your saved work is safe. Anything you were typing may need entering again.</p>
      <button type="button" className="btn btn-primary" onClick={reset}>
        Reload the page
      </button>
    </main>
  );
}
