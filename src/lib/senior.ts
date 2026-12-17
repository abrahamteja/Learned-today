import { useSyncExternalStore } from "react";

// Senior mode: a budget of par plus 10%, and failures that show only the numbers. Kept per browser.

const KEY = "learned-today:senior";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setSeniorMode(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private browsing can refuse storage; the switch still works for this page.
  }
  listeners.forEach((listener) => listener());
}

/** Whether Senior mode is on. Off on the server and during hydration. */
export function useSeniorMode(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
