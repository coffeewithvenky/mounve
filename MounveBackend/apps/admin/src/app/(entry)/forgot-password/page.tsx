"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, Notice } from "@/components/ui";
import { publicPost } from "@/lib/api";
import { useAction } from "@/lib/hooks";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(async () => void (await publicPost("/auth/forgot-password", { email })))) setSent(true);
      }}
    >
      <h1>Reset your password</h1>
      {sent ? (
        <Notice>If {email} has a staff account, a reset link is on its way. The link works for one hour.</Notice>
      ) : (
        <>
          <Field label="Your staff email">
            {(id) => <input id={id} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </>
      )}
      <p>
        <Link href="/sign-in">Back to sign in</Link>
      </p>
    </form>
  );
}
