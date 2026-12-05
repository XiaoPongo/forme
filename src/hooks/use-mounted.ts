"use client";

import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};

/**
 * True only after hydration — gates browser-dependent UI (theme toggle,
 * IndexedDB reads). useSyncExternalStore gives exactly that without a
 * setState-in-effect (server snapshot false → client snapshot true).
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}
