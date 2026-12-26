"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { NewPasswordFields } from "@/components/NewPasswordFields";
import { Notice } from "@/components/ui";
import { publicPost } from "@/lib/api";
import { useAction } from "@/lib/hooks";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, error, run } = useAction();

  if (!token) {
    return (
      <>
        <h1>This link is incomplete</h1>
        <p>
          Open the link from the email again, or <Link href="/forgot-password">ask for a new one</Link>.
        </p>
      </>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const done = await run(async () => {
          if (password !== repeat) throw new Error("The two passwords don't match.");
          await publicPost("/auth/reset-password", { token, newPassword: password });
        });
        if (done) router.replace("/sign-in?reset=1");
      }}
    >
      <h1>Choose a new password</h1>
      <NewPasswordFields password={password} repeat={repeat} onPassword={setPassword} onRepeat={setRepeat} />
      {error && <Notice tone="error">{error}</Notice>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
