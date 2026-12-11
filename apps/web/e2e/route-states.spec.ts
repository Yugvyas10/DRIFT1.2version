import { expect, test } from "@playwright/test";
import { PAGE_FAULT_COOKIE } from "../src/lib/e2e-faults";
import { E2E_URL } from "../playwright.config";
import { newAccountWithKey, noAccessibilityViolations } from "./helpers";

const unique = `${Date.now().toString(36)}s`;
const names = {
  email: `e2e-${unique}@example.com`,
  password: `e2e-only-${unique}-password`,
  org: `e2e-states-${unique}`,
  project: "petstore",
};

test("A page that fails shows the error page, and Try again loads it once the cause is gone", async ({
  page,
  context,
}) => {
  await newAccountWithKey(page, names);

  // The page fails on the server (DRIFT_E2E_FAULTS, set by the global setup): the error page names it and gives
  // a reference, never the error's message.
  await context.addCookies([{ name: PAGE_FAULT_COOKIE, value: "1", url: E2E_URL }]);
  await page.goto(`/dashboard/${names.org}`);
  await expect(page.getByRole("heading", { name: "This case could not be opened" })).toBeVisible();
  await expect(page.getByText(/^Reference\s+\S+/)).toBeVisible();
  await expect(page.getByText("injected page fault")).toHaveCount(0);
  await noAccessibilityViolations(page);

  // Regression: "Try again" must fetch the page from the server again. `reset()` only re-rendered the failed
  // result, so the page stayed on the error even after the cause was gone.
  await context.clearCookies({ name: PAGE_FAULT_COOKIE });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Projects", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Petstore" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/dashboard/${names.org}$`));
});

test("An unknown address gets the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No case with this number" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Your organisations" })).toHaveAttribute("href", "/dashboard");
  await noAccessibilityViolations(page);
});
