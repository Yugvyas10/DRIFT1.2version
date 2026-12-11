import { describe, expect, it } from "vitest";
import { InjectedPageFault, isLocalAppUrl, PAGE_FAULT_COOKIE, throwIfPageFault } from "./e2e-faults";

describe("throwIfPageFault (end-to-end tests only)", () => {
  it("does nothing while faults are off, whatever the request carries", () => {
    expect(() => {
      throwIfPageFault(false, `${PAGE_FAULT_COOKIE}=1`);
    }).not.toThrow();
  });

  it("does nothing without the fault cookie, or without cookies at all", () => {
    expect(() => {
      throwIfPageFault(true, null);
    }).not.toThrow();
    expect(() => {
      throwIfPageFault(true, "drift-session=abc; theme=dark");
    }).not.toThrow();
  });

  it("matches the cookie's name exactly, not a prefix or a value", () => {
    expect(() => {
      throwIfPageFault(true, `${PAGE_FAULT_COOKIE}-other=1; note=${PAGE_FAULT_COOKIE}`);
    }).not.toThrow();
  });

  it("fails the page when faults are on and the cookie is present, wherever it sits", () => {
    for (const header of [`${PAGE_FAULT_COOKIE}=1`, `drift-session=abc;  ${PAGE_FAULT_COOKIE}=1; theme=dark`]) {
      expect(() => {
        throwIfPageFault(true, header);
      }, header).toThrow(InjectedPageFault);
    }
  });
});

describe("isLocalAppUrl", () => {
  it("accepts only this machine", () => {
    expect(isLocalAppUrl("http://localhost:3100")).toBe(true);
    expect(isLocalAppUrl("http://127.0.0.1:3000")).toBe(true);
    expect(isLocalAppUrl("http://[::1]:3000")).toBe(true);
    expect(isLocalAppUrl("https://drift.example.com")).toBe(false);
    expect(isLocalAppUrl("http://localhost.example.com")).toBe(false);
  });
});
