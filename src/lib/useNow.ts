import { useSyncExternalStore } from "react";

const subscribeNothing = () => () => {};

let minuteCache: Date | null = null;
function startOfMinute() {
  const now = Date.now();
  const minute = now - (now % 60_000);
  if (!minuteCache || minuteCache.getTime() !== minute) minuteCache = new Date(minute);
  return minuteCache;
}

/** The current minute on the client, and null on the server, so dates never render from the server's clock. */
export function useNow(): Date | null {
  return useSyncExternalStore(subscribeNothing, startOfMinute, () => null);
}
