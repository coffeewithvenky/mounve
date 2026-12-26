"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

/** Loads a GET path. While it reloads, the previous result stays on screen. */
export function useLoad<T>(path: string) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ key: string; body?: T; error?: string }>({ key: "" });
  const key = `${path}#${version}`;

  useEffect(() => {
    let current = true;
    api.get<T>(path).then(
      (body) => current && setState({ key, body }),
      (err: unknown) => current && setState((s) => ({ key, body: s.body, error: messageOf(err) })),
    );
    return () => {
      current = false;
    };
  }, [path, key]);

  return {
    body: state.body,
    error: state.key === key ? state.error : undefined,
    loading: state.key !== key,
    reload: useCallback(() => setVersion((v) => v + 1), []),
  };
}

/** Runs one change at a time and keeps its error beside the form that caused it. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (action: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(undefined);
    try {
      await action();
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}
