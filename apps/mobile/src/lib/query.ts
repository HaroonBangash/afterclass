/**
 * Minimal data hooks: no cache library, just the states every screen needs
 * (loading, error with retry, pull-to-refresh, refetch when the screen regains
 * focus) and a helper for mutations that surfaces API field errors.
 */
import { ApiError, isApiError } from "@afterclass/api-client";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";

export interface Query<T> {
  data: T | undefined;
  error: ApiError | null;
  /** True until the first result (or error) for the current inputs arrives. */
  loading: boolean;
  /** True while a user-initiated refresh is running. */
  refreshing: boolean;
  refresh(): Promise<void>;
  /** Silent reload: keeps current data on screen and never shows the refresh spinner. */
  reload(): Promise<void>;
}

export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  return new ApiError("INTERNAL", error instanceof Error ? error.message : "Something went wrong. Please try again.", 0);
}

interface Result<T> {
  /** The inputs this result belongs to. A result for other inputs is never shown. */
  key: string;
  data: T | undefined;
  error: ApiError | null;
}

export function useQuery<T>(fetcher: () => Promise<T>, deps: readonly unknown[] = [], options: { enabled?: boolean; refetchOnFocus?: boolean; pollMs?: number } = {}): Query<T> {
  const { enabled = true, refetchOnFocus = true, pollMs } = options;
  const key = JSON.stringify(deps);
  const [result, setResult] = useState<Result<T>>({ key: "", data: undefined, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const fetcherRef = useRef(fetcher);
  const keyRef = useRef(key);
  const sequence = useRef(0);
  const focusedBefore = useRef(false);

  useEffect(() => {
    fetcherRef.current = fetcher;
    keyRef.current = key;
  });

  /** Runs the fetcher and stores the outcome, unless a newer run has started since. State is only set from the promise callbacks. */
  const execute = useCallback((forKey: string, keepDataOnError: boolean): Promise<void> => {
    const id = ++sequence.current;
    return fetcherRef.current().then(
      (data) => {
        if (id === sequence.current) setResult({ key: forKey, data, error: null });
      },
      (cause: unknown) => {
        if (id !== sequence.current) return;
        setResult((previous) => {
          // A background reload that fails keeps what is already on screen.
          if (keepDataOnError && previous.key === forKey && previous.data !== undefined) return previous;
          return { key: forKey, data: undefined, error: toApiError(cause) };
        });
      },
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void execute(key, false);
  }, [enabled, key, execute]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;
      // The mount effect above already fetched; only later returns to the screen refetch.
      if (focusedBefore.current && refetchOnFocus) void execute(keyRef.current, true);
      focusedBefore.current = true;
      // Coming back to the app (for example from the hosted checkout page) refreshes what is on screen.
      const appState = AppState.addEventListener("change", (state) => {
        if (state === "active" && refetchOnFocus) void execute(keyRef.current, true);
      });
      const timer = pollMs ? setInterval(() => void execute(keyRef.current, true), pollMs) : null;
      return () => {
        appState.remove();
        if (timer) clearInterval(timer);
      };
    }, [enabled, refetchOnFocus, pollMs, execute]),
  );

  const refresh = useCallback(() => {
    setRefreshing(true);
    return execute(keyRef.current, false).finally(() => setRefreshing(false));
  }, [execute]);
  const reload = useCallback(() => execute(keyRef.current, true), [execute]);

  const current = result.key === key;
  return {
    data: current ? result.data : undefined,
    error: current ? result.error : null,
    loading: enabled && !current,
    refreshing,
    refresh,
    reload,
  };
}

export interface Action {
  busy: boolean;
  error: ApiError | null;
  /** Field-level messages from a VALIDATION error, keyed by field name. */
  fields: Record<string, string>;
  clear(): void;
  /** Runs a mutation. Resolves to its result, or `undefined` if it failed (the error is then in `error`). */
  run<R>(task: () => Promise<R>, options?: { alertOnError?: boolean }): Promise<R | undefined>;
}

export function useAction(): Action {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const run = useCallback(async <R,>(task: () => Promise<R>, options: { alertOnError?: boolean } = {}): Promise<R | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await task();
    } catch (cause) {
      const apiError = toApiError(cause);
      setError(apiError);
      if (options.alertOnError) Alert.alert("That did not work", apiError.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);

  const clear = useCallback(() => setError(null), []);
  return { busy, error, fields: error?.fields ?? {}, clear, run };
}

/** Asks for confirmation before something that is hard to undo. */
export function confirm(title: string, message: string, confirmLabel: string, onConfirm: () => void, destructive = false): void {
  Alert.alert(title, message, [
    { text: "Not now", style: "cancel" },
    { text: confirmLabel, style: destructive ? "destructive" : "default", onPress: onConfirm },
  ]);
}
