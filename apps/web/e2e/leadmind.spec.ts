import { expect, test } from "@playwright/test";
import path from "path";

const SHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
}

test("LeadMind AI complete UrbanNest Realty E2E flow", async ({ page }) => {
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(`console.error: ${msg.text()}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    if (res.status() === 404) consoleErrors.push(`404: ${res.url()}`);
  });

  // 1. Login screen & honest live status pills
  await page.goto("/");
  await page.waitForURL("**/login");
  await expect(page.getByText("LeadMind AI")).toBeVisible();
  await expect(page.getByText(/DB/)).toBeVisible();
  await page.getByRole("button", { name: "Fill Demo" }).click();
  await maybeShot(page, "01-login");
  await page.locator("form").getByRole("button", { name: "Sign In" }).click();

  // 2. Overview dashboard
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByRole("heading", { name: "Sales Overview" })).toBeVisible();
  await expect(page.getByText("Demonstration dataset active")).toBeVisible();
  await expect(page.getByText("Lead Pipeline")).toBeVisible();
  await page.waitForTimeout(400);
  await maybeShot(page, "02-overview");

  // Check no severe horizontal overflow on desktop
  const overflowOverview = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  );
  expect(overflowOverview).toBe(false);

  // 3. Leads table + Kanban pipeline + Priya detail history
  await page.goto("/leads");
  await expect(page.getByRole("heading", { name: "Leads & Pipeline" })).toBeVisible();
  await expect(page.getByText("Priya Nair")).toBeVisible();
  await expect(page.getByText("Arjun Rao")).toBeVisible();
  await maybeShot(page, "03-leads");
  await page.getByRole("button", { name: "Pipeline" }).click();
  await expect(page.locator("span", { hasText: "Visit Scheduled" }).first()).toBeVisible();
  await page.getByText("Priya Nair").first().click();
  await page.waitForURL("**/leads/**");
  await expect(page.getByText(/Requirement Evolution History/)).toBeVisible();
  await expect(page.getByText(/₹70\.0 L → ₹75\.0 L/)).toBeVisible();

  // 4. AI Memory — honest Hindsight status + Memory ON vs OFF comparison
  await page.goto("/memory");
  await expect(page.getByRole("heading", { name: "AI Memory — Hindsight" })).toBeVisible();
  await expect(page.getByText(/Hindsight status: Unreachable|Hindsight status: Disabled/)).toBeVisible();
  await page.getByRole("button", { name: "Run Comparison" }).click();
  await expect(page.getByText("WITH MEMORY (PostgreSQL + Hindsight)")).toBeVisible();
  await expect(page.getByText("WITHOUT MEMORY (Stateless Baseline)")).toBeVisible();
  await maybeShot(page, "04-memory-compare");

  // 5. Conversations — live qualification & location change
  await page.goto("/conversations");
  await expect(page.getByRole("heading", { name: "Conversations" })).toBeVisible();
  await page.getByRole("button", { name: /Arjun Rao/ }).first().click();
  await expect(page.getByText("Gachibowli").first()).toBeVisible();
  await maybeShot(page, "05-conversations");

  // 6. Follow-ups
  await page.goto("/follow-ups");
  await expect(page.getByRole("heading", { name: "Follow-up Engine" })).toBeVisible();
  await expect(page.getByText("Site Visit Appointments")).toBeVisible();

  // 7. Properties & Deterministic Matcher
  await page.goto("/properties");
  await expect(page.getByRole("heading", { name: "Property Catalogue & Matching" })).toBeVisible();
  await page.getByRole("button", { name: "Match Properties" }).click();
  await expect(page.getByText(/Exact|Approximate/).first()).toBeVisible();
  await maybeShot(page, "06-properties");

  // 8. Handoffs briefing
  await page.goto("/handoffs");
  await expect(page.getByRole("heading", { name: "Human Handoff Queue" })).toBeVisible();
  await expect(page.getByText(/Salesperson Briefing/)).toBeVisible();
  await maybeShot(page, "07-handoffs");

  // 9. Analytics
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Sales & AI Operations Analytics" })).toBeVisible();
  await expect(page.getByText("Conversion Funnel by Stage")).toBeVisible();

  // 10. Settings
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings & Integrations" })).toBeVisible();
  await expect(page.getByText("Sales Executives (5)")).toBeVisible();

  // Verify mobile viewport (390px) does not break login/overview layout
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sales Overview" })).toBeVisible();
  const overflowMobile = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 4
  );
  expect(overflowMobile).toBe(false);

  expect(serverErrors, `Server 5xx errors: ${serverErrors.join("; ")}`).toEqual([]);
  expect(consoleErrors, `Console/page errors: ${consoleErrors.join("; ")}`).toEqual([]);
});
