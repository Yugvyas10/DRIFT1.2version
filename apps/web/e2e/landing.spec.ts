import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { LandingData } from "../src/lib/landing-cases";
import { consoleErrors, noAccessibilityViolations } from "./helpers";

// Read, not imported: Playwright loads specs with Node's loader, which needs an import attribute for JSON.
const data = JSON.parse(
  readFileSync(new URL("../src/generated/landing-cases.json", import.meta.url), "utf8")
) as LandingData;

test("The landing page shows the generated case: exhibit, custody hashes, stages and the case switcher", async ({
  page,
}) => {
  const errors = consoleErrors(page);
  const [lead, other] = data.cases;
  if (!lead?.exhibit || other === undefined) throw new Error("the generated cases changed shape");

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/no evidence, no verdict/i);

  // E-1 is the real failing sample, with its rejected line marked and the redacted value never shown.
  const exhibit = page.locator("figure").first();
  await expect(exhibit.getByText(lead.exhibit.request)).toBeVisible();
  await expect(exhibit.locator(".animate-mark")).toContainText(lead.exhibit.pointer.slice(1));
  await expect(page.getByText("[REDACTED:")).toHaveCount(0);

  // The chain of custody carries the report's own stage hashes.
  const first = lead.stages[0];
  if (first === undefined) throw new Error("no stages");
  await expect(page.getByTitle(first.hash)).toBeVisible();

  // A stage opens to what it produced.
  const corpus = page.locator("#how-it-works details").filter({ hasText: "Corpus" });
  await corpus.locator("summary").click();
  await expect(corpus.getByText(/values? redacted in/)).toBeVisible();

  // The switcher is a keyboard-operable tab list; the other case has its own gate.
  const tabs = page.getByRole("tablist", { name: "Example cases" });
  await tabs.getByRole("tab").first().focus();
  await page.keyboard.press("ArrowRight");
  const selected = tabs.getByRole("tab", { selected: true });
  await expect(selected).toContainText(other.title);
  await expect(page.getByRole("tabpanel")).toContainText(other.gate.passed ? "Gate passed" : "Gate failed");
  await noAccessibilityViolations(page);

  expect(errors).toEqual([]);
});
