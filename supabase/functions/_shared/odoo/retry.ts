/** Odoo answers 429 without running the call when it is busy, so asking again is safe. */
export async function retry429<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (err) {
      if (attempt > 4 || !(err instanceof Error && err.message.includes("HTTP 429"))) throw err;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
}
