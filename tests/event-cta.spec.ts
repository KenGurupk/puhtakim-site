import { expect, test } from "@playwright/test";

test("the August 28 finale stays viewable from home and from old ticket links", async ({ page }) => {
  await page.goto("/#tickets");
  const tickets = page.locator("#tickets");
  const homeStop = page.locator("#push-tour article").filter({ hasText: "Calima" });
  await expect(homeStop.getByText("האירוע הסתיים", { exact: true })).toBeVisible();
  await expect(homeStop.getByRole("button")).toHaveCount(0);
  await expect(tickets.getByRole("heading", { name: "האירוע הסתיים" })).toBeVisible();
  await expect(tickets).toContainText("28.8.2026");
  await tickets.getByRole("link", { name: "לפרטי האירוע וללוח הזמנים" }).click();

  await expect(page).toHaveURL(/\/events#final-event-schedule$/);
  const schedule = page.locator("#final-event-schedule");
  await expect(schedule.getByText("האירוע הסתיים", { exact: true })).toBeVisible();
  await expect(schedule).toContainText("12:00–15:00");
  await expect(schedule.getByRole("img", { name: /Calima/ })).toBeVisible();

  await page.goto("/events#tickets");
  await expect(tickets.getByRole("heading", { name: "האירוע הסתיים" })).toBeVisible();
  const eventCards = page.locator("#event-stops article");
  await expect(eventCards).toHaveCount(4);
  await expect(eventCards.filter({ hasText: "Calima" })).toContainText("28.08");
  await expect(eventCards.getByText("האירוע הסתיים", { exact: true })).toHaveCount(4);
  await expect(eventCards.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /לרכישת כרטיס|שמרו לי מקום/ })).toHaveCount(0);
  await expect(page.locator('a[href*="pay.grow.link"]')).toHaveCount(0);
});

test("an old Calima ticket request is closed before any checkout is created", async ({ request }) => {
  const response = await request.post("/api/checkout-intents", {
    data: { ticketType: "single", selectedEventIds: ["push-tour-calima"] }
  });
  expect(response.status()).toBe(400);
  const body = await response.json();
  expect(body.error).toBe("האירוע הסתיים");
  expect(body).not.toHaveProperty("checkoutReference");
  expect(body).not.toHaveProperty("paymentUrl");
});
