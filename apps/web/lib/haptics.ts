// A tiny tap you can feel on phones that support it (Android). Silent elsewhere.
// Only for finger presses: keyboard input never gets it.
export function tick(ms = 8): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(ms);
  } catch {
    // Some browsers throw if vibration is blocked; the press still works.
  }
}
