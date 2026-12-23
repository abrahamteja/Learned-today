import { useSyncExternalStore } from "react";
import { LAYERS_KEY } from "@/content/layers";

// Whether this browser has finished the seven-layers lesson, kept next to progress.

const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(LAYERS_KEY) === "done";
  } catch {
    return false;
  }
}

export function markLayersDone() {
  try {
    window.localStorage.setItem(LAYERS_KEY, "done");
  } catch {
    // Private browsing: the lesson still works, it just isn't remembered.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True once the lesson is finished in this browser. False on the server. */
export function useLayersDone(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
