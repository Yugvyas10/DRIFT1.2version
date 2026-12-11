/**
 * TEST-ONLY fault injection for the Playwright suite. It lets an end-to-end test make a signed-in page fail on the
 * server, so the error page and its "Try again" can be tested against the built app.
 *
 * It does nothing unless DRIFT_E2E_FAULTS=1, and the environment check refuses that setting unless APP_URL is a
 * localhost address (`env-schema.ts`), so a deployed app cannot turn it on. With it on, a request that carries
 * the `drift-e2e-fault` cookie fails while rendering the page.
 */
export const PAGE_FAULT_COOKIE = "drift-e2e-fault";

/** The error an injected fault throws. Its message is fixed and names no user data. */
export class InjectedPageFault extends Error {
  constructor() {
    super("injected page fault (DRIFT_E2E_FAULTS, end-to-end tests only)");
    this.name = "InjectedPageFault";
  }
}

/** Throws `InjectedPageFault` when faults are enabled and the request's cookie header carries the fault cookie. */
export function throwIfPageFault(enabled: boolean, cookieHeader: string | null): void {
  if (!enabled || cookieHeader === null) return;
  const names = cookieHeader.split(";").map((pair) => pair.split("=", 1)[0]?.trim());
  if (names.includes(PAGE_FAULT_COOKIE)) throw new InjectedPageFault();
}

/** Hosts an app may have when DRIFT_E2E_FAULTS is on: only this machine. */
export function isLocalAppUrl(appUrl: string): boolean {
  const { hostname } = new URL(appUrl);
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}
