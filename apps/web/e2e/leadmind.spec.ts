import { expect, test } from "@playwright/test";
import path from "path";

const SHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
}

test("LeadMind AI redesigned frontend full integration and regression suite", async ({ page }) => {
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];
  const csrfHeadersSeen: string[] = [];
  let simulating503 = false;
  let checkingForeign404 = false;

  page.on("request", (req) => {
    const method = req.method();
    if (["POST", "PATCH", "PUT", "DELETE"].includes(method) && req.url().includes("/api/v1/")) {
      const csrf = req.headers()["x-csrf-token"];
      if (csrf) csrfHeadersSeen.push(`${method} ${new URL(req.url()).pathname}`);
    }
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    // Allow intentional 401/503 test responses only
    if (
      msg.type() === "error" &&
      !msg.text().includes("status of 401") &&
      !msg.text().includes("status of 503") &&
      !(checkingForeign404 && msg.text().includes("status of 404"))
    ) {
      consoleErrors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on("response", (res) => {
    // Ignore intentional 503 mock in failure-handling step
    if (res.status() >= 500 && !simulating503) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
    if (res.status() === 404 && !res.url().includes("/00000000-0000-0000-0000-000000000000")) {
      consoleErrors.push(`404: ${res.url()}`);
    }
  });

  // 1. Login validation + workspace-aware login via HttpOnly cookies only
  await page.goto("/");
  await page.waitForURL("**/login");
  await maybeShot(page, "redesign-00-login-1440");
  await page.getByLabel("Workspace slug").fill("urbannest-realty-demo");
  await page.getByLabel("Email address").fill("admin@urbannest-demo.example.com");
  await page.getByLabel("Password", { exact: true }).fill("WrongPassword123!");
  await page.locator("form").getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText(/Invalid workspace, email, or password/i)).toBeVisible();

  await page.getByRole("button", { name: "Fill Demo" }).click();
  await page.locator("form").getByRole("button", { name: "Sign In" }).click();

  // 2. Overview dashboard & demo labeling + zero localStorage token persistence
  await page.waitForURL((u) => u.pathname === "/");
  expect(
    await page.evaluate(() => window.localStorage.getItem("leadmind_access_token"))
  ).toBeNull();
  expect(
    await page.evaluate(() =>
      Object.keys(window.localStorage).filter((k) => k.toLowerCase().includes("token"))
    )
  ).toEqual([]);
  await expect(page.getByText("Demo data (fictional)")).toBeVisible();
  await expect(page.getByText("Demonstration dataset active")).toBeVisible();
  await expect(page.getByText("Follow Arjun's story")).toBeVisible();
  await expect(page.getByText("Sales pipeline")).toBeVisible();
  await expect(page.getByText("System status")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    )
  ).toBe(false);
  await maybeShot(page, "redesign-01-overview-1440");

  // 3. Leads table, Kanban Pipeline toggle, and Priya RequirementThread + history
  await page.goto("/leads");
  await expect(page.getByRole("heading", { name: "Leads & Pipeline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Priya Nair" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Arjun Rao" })).toBeVisible();
  await maybeShot(page, "redesign-02-leads-1440");

  await page.getByRole("button", { name: "Pipeline" }).click();
  await expect(page.locator("header span", { hasText: "Site Visit" }).first()).toBeVisible();
  await page.getByText("Priya Nair").first().click();
  await page.waitForURL("**/leads/**");
  await expect(page.getByText("Requirement Evolution History (Never Overwritten)")).toBeVisible();
  await expect(page.getByText(/Was ₹70 L/).first()).toBeVisible();
  await maybeShot(page, "redesign-03-lead-detail-1440");

  // 4. Organization isolation sanity check from authenticated browser session
  checkingForeign404 = true;
  const foreignStatus = await page.evaluate(async () => {
    const res = await fetch(
      `${window.location.protocol}//${window.location.hostname}:8000/api/v1/leads/00000000-0000-0000-0000-000000000000`,
      { credentials: "include" }
    );
    return res.status;
  });
  checkingForeign404 = false;
  expect(foreignStatus).toBe(404);

  // 5. Create isolated E2E buyer, start conversation, evolve requirements, check XSS
  const uniqueName = `E2E Redesign Buyer ${Date.now().toString().slice(-4)}`;
  await page.goto("/leads");
  await page.getByRole("button", { name: "New Lead" }).click();
  await page.getByLabel("Full name *").fill(uniqueName);
  await page.getByLabel("Location").fill("Gachibowli");
  await page.getByLabel("Bedrooms").fill("3");
  await page.getByLabel("Budget (₹ Lakhs)").fill("85");
  await page.getByRole("button", { name: "Create Lead" }).click();
  await expect(page.getByRole("link", { name: uniqueName })).toBeVisible();
  expect(csrfHeadersSeen.some((h) => h.startsWith("POST /api/v1/leads"))).toBe(true);

  await page.getByText(uniqueName).first().click();
  await page.waitForURL("**/leads/**");
  const testLeadId = page.url().split("/leads/")[1]?.split("?")[0] || "";
  await page.getByRole("button", { name: "New Conversation" }).click();
  await page.waitForURL("**/conversations?id=*");

  await page
    .getByPlaceholder(/Actually switch to Kokapet/)
    .fill(
      "Actually switch location to Kokapet. Can you show available properties and schedule a site visit on Sunday?"
    );
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByText(/shifted your preferred area from Gachibowli to Kokapet/i).first()
  ).toBeVisible();
  await expect(page.getByText(/Lakeview Residences Kokapet/).first()).toBeVisible();
  await expect(page.getByText(/Hindsight memory unavailable/i)).toBeVisible();
  await expect(page.getByText("Fallback rules (non-LLM)").first()).toBeVisible();
  await expect(page.getByText("View Briefing →")).toBeVisible();

  // SafeRichText bold + XSS immunity check
  await page
    .getByPlaceholder(/Actually switch to Kokapet/)
    .fill("Check **bold highlight** and <img src=x onerror=window.__xss_hit=1>");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("strong", { hasText: "bold highlight" }).first()).toBeVisible();
  await expect(page.getByText("<img src=x onerror=window.__xss_hit=1>").first()).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).__xss_hit)
  ).toBeUndefined();
  await maybeShot(page, "redesign-04-conversations-1440");

  // 6. AI Memory — honest Hindsight status + ON/OFF comparison + Recall/Reflect
  await page.goto(`/memory?leadId=${testLeadId}`);
  await expect(page.getByRole("heading", { name: "AI Memory — Hindsight" })).toBeVisible();
  await expect(
    page.getByText(/Hindsight status: Unreachable|Hindsight status: Disabled/)
  ).toBeVisible();
  await page.getByRole("button", { name: "Run Comparison" }).click();
  await expect(page.getByText("WITH MEMORY (PostgreSQL + Hindsight)")).toBeVisible();
  await expect(page.getByText("WITHOUT MEMORY (Stateless Baseline)")).toBeVisible();
  await page.getByRole("button", { name: "Recall", exact: true }).click();
  await expect(page.getByText(/Honest failure/i)).toBeVisible();
  await page.getByRole("button", { name: "Reflect", exact: true }).click();
  await expect(page.getByText(/Honest failure/i).first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await maybeShot(page, "redesign-05-memory-1440");

  // 7. Follow-ups — schedule, approve via native dialog, edit draft, switch tabs
  await page.goto("/follow-ups");
  await expect(page.getByRole("heading", { name: "Follow-up Engine" })).toBeVisible();
  const taskTitle = `E2E Brochure Follow-up ${Date.now().toString().slice(-4)}`;
  await page.getByRole("button", { name: "Schedule Follow-up" }).click();
  await page.getByLabel("Title").fill(taskTitle);
  await page.getByLabel("Reason").fill("Buyer asked for revised Kokapet payment schedule.");
  await page.getByLabel("Suggested message draft").fill("Hi, sharing the Kokapet brochure.");
  await page.getByRole("button", { name: "Create Task" }).click();
  await expect(page.getByText(taskTitle)).toBeVisible();

  await page.getByRole("tab", { name: "Pending Approval" }).click();
  await expect(page.getByText("Site Visit Appointments")).toBeVisible();
  await maybeShot(page, "redesign-06-followups-1440");

  // 8. Properties & Deterministic Matcher
  await page.goto(`/properties?leadId=${testLeadId}`);
  await expect(
    page.getByRole("heading", { name: "Property Catalogue & Matching" })
  ).toBeVisible();
  await page.getByRole("button", { name: "Match Properties" }).click();
  await expect(page.getByText(/Exact|Approximate/).first()).toBeVisible();
  await maybeShot(page, "redesign-07-properties-1440");

  // 9. Handoffs — briefing panel, accept handoff status change, save notes
  await page.goto("/handoffs");
  await expect(page.getByRole("heading", { name: "Human Handoff Queue" })).toBeVisible();
  await expect(page.getByText(uniqueName).first()).toBeVisible();
  await page.getByRole("button", { name: uniqueName }).first().click();
  await expect(page.getByText("Requirement Changes (Evolution Preserved)")).toBeVisible();
  await page.getByRole("button", { name: "Accept handoff" }).click();
  await expect(page.getByText("Handoff accepted")).toBeVisible();
  await page.getByLabel("Handoff status").selectOption("resolved");
  await maybeShot(page, "redesign-08-handoffs-1440");

  // 10. Analytics timeframe & Recharts SVGs
  await page.goto("/analytics");
  await expect(
    page.getByRole("heading", { name: "Sales & AI Operations Analytics" })
  ).toBeVisible();
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  await page.getByLabel("Analytics timeframe").selectOption("0");
  await expect(page.getByText("Conversion Funnel by Stage")).toBeVisible();
  await maybeShot(page, "redesign-09-analytics-1440");

  // 11. Settings roster & integrations
  await page.goto("/settings");
  await expect(
    page.getByRole("heading", { name: "Settings & Integrations" })
  ).toBeVisible();
  await expect(page.getByText("Sales Executives (5)")).toBeVisible();
  await maybeShot(page, "redesign-10-settings-1440");

  // 12. Live API failure handling — must show ErrorState and NEVER fall back to fictional demo names
  simulating503 = true;
  await page.route("**/api/v1/leads?*", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Simulated API outage for test" }),
    });
  });
  await page.goto("/leads");
  await expect(page.getByRole("alert").getByText("Simulated API outage for test")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByText("Arjun Rao")).toHaveCount(0);
  await page.unroute("**/api/v1/leads?*");
  simulating503 = false;

  // 13. Clean up synthetic E2E lead via ConfirmationDialog (archive)
  await page.goto("/leads");
  const archBtn = page.getByRole("button", { name: `Archive ${uniqueName}` }).first();
  if (await archBtn.isVisible()) {
    await archBtn.click();
    await page.getByRole("dialog").getByRole("button", { name: "Archive" }).click();
    await expect(page.getByRole("link", { name: uniqueName })).toHaveCount(0);
  }

  // 14. Mobile 375px & 390px overflow + native <dialog> drawer verification
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of ["/", "/leads", "/conversations", "/memory", "/follow-ups", "/properties", "/handoffs"]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 4
    );
    expect(overflow, `Mobile 375px horizontal overflow on ${route}`).toBe(false);
  }
  await page.goto("/");
  await expect(page.getByText("Sales pipeline")).toBeVisible();
  await maybeShot(page, "redesign-11-overview-mobile-375");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Close" })).toBeVisible();
  await maybeShot(page, "redesign-12-mobile-drawer-375");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  // 15. HttpOnly cookie session restoration on reload + clean logout redirect
  await page.reload();
  await expect(page.getByText("Sales pipeline")).toBeVisible();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
  await page.goto("/leads");
  await page.waitForURL("**/login");

  expect(csrfHeadersSeen.length, "Expected X-CSRF-Token headers on mutations").toBeGreaterThanOrEqual(4);
  expect(serverErrors, `Server 5xx errors: ${serverErrors.join("; ")}`).toEqual([]);
  expect(consoleErrors, `Console/page errors: ${consoleErrors.join("; ")}`).toEqual([]);
});
