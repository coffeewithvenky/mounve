"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Field, Notice } from "@/components/ui";
import { signIn } from "@/lib/api";
import { useAction } from "@/lib/hooks";

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!(await run(() => signIn(email, password)))) return;
        const next = params.get("next") ?? "/";
        // Only ever to a page of this site.
        router.replace(/^\/(?![/\\])/.test(next) ? next : "/");
      }}
    >
      <h1>Staff sign in</h1>
      {params.get("reset") && <Notice>Your password has been changed. Sign in with the new one.</Notice>}
      <Field label="Email">
        {(id) => <input id={id} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <Field label="Password">
        {(id) => (
          <input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p>
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
    </form>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
