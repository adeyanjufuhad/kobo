/** Copy code / Paste code helpers show in development and demo builds only (TASK-03 §9). */
export const DEV_TOOLS =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEMO === "1";
