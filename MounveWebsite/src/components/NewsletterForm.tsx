"use client";

import { useActionState } from "react";
import { subscribe, type SubscribeState } from "@/lib/newsletter";

/** Only rendered when NEWSLETTER_ENDPOINT is configured; submits via a server action. */
export function NewsletterForm() {
  const [state, action, pending] = useActionState<SubscribeState, FormData>(subscribe, { status: "idle" });
  return (
    <form action={action} className="field" aria-labelledby="newsletter-title" noValidate>
      <h2 id="newsletter-title">Newsletter</h2>
      <label htmlFor="newsletter-email" className="small muted">
        New colours and launches, occasionally.
      </label>
      <div className="newsletter__row">
        <input
          id="newsletter-email"
          className="input"
          type="email"
          name="email"
          autoComplete="email"
          required
          placeholder="Email address"
          aria-describedby="newsletter-status"
          aria-invalid={state.status === "error" || undefined}
        />
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Joining…" : "Join"}
        </button>
      </div>
      <p id="newsletter-status" className={`status${state.status === "error" ? " status--error" : ""}`} role="status">
        {state.status === "success" ? "Thanks — please check your inbox to confirm." : state.status === "error" ? state.message : ""}
      </p>
    </form>
  );
}
