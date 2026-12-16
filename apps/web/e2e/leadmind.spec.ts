import { expect, test } from "@playwright/test";
import path from "path";

const SHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";

async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
}

test("LeadMind AI comprehensive multi-route desktop and mobile audit", async ({ page }) => {
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    // Allow intentional 401 test response during invalid-password verification only
    if (msg.type() === "error" && !msg.text().includes("status of 401")) {
      consoleErrors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    if (res.status() === 404) consoleErrors.push(`404: ${res.url()}`);
  });

  // 1. Login error handling (workspace-aware) + demo login using HttpOnly cookies only
  await page.goto("/");
  await page.waitForURL("**/login");
  await page.getByLabel("Workspace slug").fill("urbannest-realty-demo");
  await page.getByLabel("Email address").fill("admin@urbannest-demo.example.com");
  await page.getByLabel("Password").fill("WrongPassword123!");
  await page.locator("form").getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText(/Invalid workspace, email, or password/i)).toBeVisible();

  await page.getByRole("button", { name: "Fill Demo" }).click();
  await page.locator("form").getByRole("button", { name: "Sign In" }).click();

  // 2. Overview dashboard & rendered Recharts SVGs; assert zero JWT stored in localStorage
  await page.waitForURL((u) => u.pathname === "/");
  expect(
    await page.evaluate(() => window.localStorage.getItem("leadmind_access_token"))
  ).toBeNull();
  expect(
    await page.evaluate(() => Object.keys(window.localStorage).filter((k) => k.toLowerCase().includes("token")))
  ).toEqual([]);
  await expect(page.getByRole("heading", { name: "Sales Overview" })).toBeVisible();
  await expect(page.getByText("Demonstration dataset active")).toBeVisible();
  await expect(page.getByText("1 · Problem & Enquiry")).toBeVisible();
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    )
  ).toBe(false);

  // 3. Leads table + Kanban + Priya requirement history
  await page.goto("/leads");
  await expect(page.getByRole("heading", { name: "Leads & Pipeline" })).toBeVisible();
  await expect(page.getByText("Priya Nair")).toBeVisible();
  await expect(page.getByText("Arjun Rao")).toBeVisible();
  await page.getByRole("button", { name: "Pipeline" }).click();
  await expect(page.locator("span", { hasText: "Visit Scheduled" }).first()).toBeVisible();
  await page.getByText("Priya Nair").first().click();
  await page.waitForURL("**/leads/**");
  await expect(page.getByText(/Requirement Evolution History/)).toBeVisible();
  await expect(page.getByText(/₹70\.0 L → ₹75\.0 L/)).toBeVisible();

  // 4. Create an isolated E2E prospect, converse, change budget & location, escalate!
  const uniqueName = `E2E Audit Buyer ${Date.now().toString().slice(-4)}`;
  await page.goto("/leads");
  await page.getByRole("button", { name: "New Lead" }).click();
  await page.getByLabel("Full name *").fill(uniqueName);
  await page.getByLabel("Location").fill("Gachibowli");
  await page.getByLabel("Bedrooms").fill("3");
  await page.getByLabel("Budget (₹ Lakhs)").fill("85");
  await page.getByRole("button", { name: "Create Lead" }).click();
  await expect(page.getByText(uniqueName)).toBeVisible();

  await page.getByText(uniqueName).first().click();
  await page.waitForURL("**/leads/**");
  const testLeadUrl = page.url();
  const testLeadId = testLeadUrl.split("/leads/")[1]?.split("?")[0] || "";
  await page.getByRole("button", { name: "New Conversation" }).click();
  await page.waitForURL("**/conversations?id=*");

  // Send message changing location Gachibowli -> Kokapet + asking options + requesting site visit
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
  await expect(page.locator("header, main").getByText("Handed Off").first()).toBeVisible();
  await expect(page.getByText("Fallback rules (non-LLM)").first()).toBeVisible();

  // SafeRichText formatting + XSS check: **bold** renders as <strong>, HTML never executes
  await page
    .getByPlaceholder(/Actually switch to Kokapet/)
    .fill("Check **bold highlight** and <img src=x onerror=window.__xss_hit=1>");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("strong", { hasText: "bold highlight" }).first()).toBeVisible();
  await expect(page.getByText("<img src=x onerror=window.__xss_hit=1>").first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__xss_hit)).toBeUndefined();

  // 5. AI Memory — honest Hindsight status + Memory ON vs OFF comparison + Recall button error safety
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

  // 6. Follow-ups tabs & Run Due
  await page.goto("/follow-ups");
  await expect(page.getByRole("heading", { name: "Follow-up Engine" })).toBeVisible();
  await page.getByRole("button", { name: "Pending Approval" }).click();
  await expect(page.getByText("Site Visit Appointments")).toBeVisible();
  await maybeShot(page, "audit-followups");

  // 7. Properties & Deterministic Matcher
  await page.goto(`/properties?leadId=${testLeadId}`);
  await expect(page.getByRole("heading", { name: "Property Catalogue & Matching" })).toBeVisible();
  await page.getByRole("button", { name: "Match Properties" }).click();
  await expect(page.getByText(/Exact|Approximate/).first()).toBeVisible();

  // 8. Handoffs briefing shows our newly escalated lead & requirement evolution
  await page.goto("/handoffs");
  await expect(page.getByRole("heading", { name: "Human Handoff Queue" })).toBeVisible();
  await expect(page.getByText(uniqueName).first()).toBeVisible();
  await expect(page.getByText("Requirement Changes (Evolution Preserved)")).toBeVisible();

  // 9. Analytics timeframe filter & charts
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Sales & AI Operations Analytics" })).toBeVisible();
  await page.locator("select").first().selectOption("0");
  await expect(page.getByText("Conversion Funnel by Stage")).toBeVisible();
  await maybeShot(page, "audit-analytics");

  // 10. Settings roster & integrations
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings & Integrations" })).toBeVisible();
  await expect(page.getByText("Sales Executives (5)")).toBeVisible();
  await maybeShot(page, "audit-settings");

  // Clean up our synthetic E2E lead (archive) so demo DB stays tidy
  await page.goto("/leads");
  const archBtn = page.getByRole("button", { name: `Archive ${uniqueName}` });
  if (await archBtn.isVisible()) {
    page.once("dialog", (d) => d.accept());
    await archBtn.click();
    await expect(page.getByText(uniqueName)).toHaveCount(0);
  }

  // 11. Mobile 390px layout & navigation drawer verification
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/leads", "/memory", "/follow-ups", "/properties", "/handoffs"]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 4
    );
    expect(overflow, `Mobile horizontal overflow on ${route}`).toBe(false);
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("button", { name: "Close navigation" })).toBeVisible();
  await maybeShot(page, "audit-mobile-overview");
  await page.getByRole("button", { name: "Close navigation" }).click();

  // 12. Verify HttpOnly cookie session restoration on reload and clean logout redirect
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sales Overview" })).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
  await page.goto("/leads");
  await page.waitForURL("**/login");

  expect(serverErrors, `Server 5xx errors: ${serverErrors.join("; ")}`).toEqual([]);
  expect(consoleErrors, `Console/page errors: ${consoleErrors.join("; ")}`).toEqual([]);
});
