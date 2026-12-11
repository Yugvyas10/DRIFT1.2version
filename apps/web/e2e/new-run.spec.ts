import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { consoleErrors, newAccountWithKey, noAccessibilityViolations } from "./helpers";

const unique = `${Date.now().toString(36)}n`;
const names = {
  email: `e2e-${unique}@example.com`,
  password: `e2e-only-${unique}-password`,
  org: `e2e-new-run-${unique}`,
  project: "petstore",
};
const petstore = (file: string) => fileURLToPath(new URL(`../../../examples/petstore/${file}`, import.meta.url));

test("New run: two contracts uploaded in the browser run on the worker like drift run", async ({ page }) => {
  const errors = consoleErrors(page);
  await newAccountWithKey(page, names);

  // An empty project offers the form, and so does the run list's header.
  await page.goto(`/dashboard/${names.org}/${names.project}`);
  await expect(page.getByRole("link", { name: "Start one here" })).toBeVisible();
  await page.getByRole("link", { name: "New run" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/${names.org}/${names.project}/runs/new$`));
  await noAccessibilityViolations(page);

  // A malformed commit is refused by the server (the browser's pattern check is bypassed here on purpose).
  await page.getByLabel("Old contract (base)").setInputFiles(petstore("v1.yaml"));
  await page.getByLabel("New contract (head)").setInputFiles(petstore("v2-breaking.yaml"));
  await expect(page.getByText("v2-breaking.yaml")).toBeVisible();
  // The commit, branch, fail-on and seed are folded away under "Advanced".
  await page.getByText("Advanced: commit, branch, fail on, seed").click();
  await page.getByLabel(/^Commit/).evaluate((input) => {
    input.removeAttribute("pattern");
  });
  await page.getByLabel(/^Commit/).fill("not-a-sha");
  await page.getByRole("button", { name: "Start run" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "commit: the full 40-character SHA" })).toBeVisible();

  // Without a commit: the run is queued for the worker, completes, and shows "commit none" rather than a hash.
  await page.getByLabel("Old contract (base)").setInputFiles(petstore("v1.yaml"));
  await page.getByLabel("New contract (head)").setInputFiles(petstore("v2-breaking.yaml"));
  await page.getByLabel(/^Commit/).fill("");
  await page.getByLabel(/^Branch/).fill("from-the-browser");
  await page.getByRole("button", { name: "Start run" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/${names.org}/${names.project}/runs/run_[0-9a-z]+$`));
  await expect(page.getByTestId("run-status")).toHaveText("complete", { timeout: 30_000 });
  await expect(page.getByText(/run on the platform · manual · commit\s+none/)).toBeVisible();
  await expect(page.getByTestId("gate")).toContainText("Gate failed");
  await expect(page.locator('[data-testid="canvas-stage"][data-status="succeeded"]')).toHaveCount(6);

  // It is listed like any other run, under the branch it was given.
  await page.goto(`/dashboard/${names.org}/${names.project}`);
  await expect(page.getByTestId("run").filter({ hasText: "from-the-browser" })).toHaveCount(1);

  // "Use an example" starts a run on the repository's example contracts, read on the server, in one click.
  await page.goto(`/dashboard/${names.org}/${names.project}/runs/new`);
  await page.getByRole("button", { name: "Petstore, a breaking change, with recorded traffic" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/${names.org}/${names.project}/runs/run_[0-9a-z]+$`));
  await expect(page.getByTestId("run-status")).toHaveText("complete", { timeout: 30_000 });
  await expect(page.getByTestId("gate")).toContainText("Gate failed");

  expect(errors).toEqual([]);
});
