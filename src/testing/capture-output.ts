import { inspect } from "node:util";
import { onTestFinished, vi } from "vitest";

/**
 * Silences the console for the calling test. The returned function gives
 * everything that was logged, as the console would print it.
 */
export function captureOutput(): () => string {
  const lines: string[] = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    const spy = vi.spyOn(console, method).mockImplementation((...args) => {
      lines.push(args.map((arg) => inspect(arg, { depth: 10 })).join(" "));
    });
    onTestFinished(() => {
      spy.mockRestore();
    });
  }
  return () => lines.join("\n");
}
