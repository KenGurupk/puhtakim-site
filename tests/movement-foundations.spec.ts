import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { january } from "../lib/course-catalog";

const api = "/api/classes/movement-foundations",
  admin = "/api/admin/course-cycles",
  fixture = "http://127.0.0.1:4012";
test.beforeEach(async ({ request }) => {
  expect((await request.post(fixture + "/__test__/reset")).ok()).toBeTruthy();
});
test("adult landing, single charge and protected health data", async ({
  page,
  request,
}) => {
  // Keep the browser journey independent of the calendar on the test runner.
  const auth = await request.post("/api/admin/login", {
    form: { username: "fixture-admin", password: "fixture-password" },
    maxRedirects: 0,
  });
  const headers = { Cookie: auth.headers()["set-cookie"].split(";")[0] };
  const cycle = {
    ...january,
    id: "qa-browser",
    dates: ["2099-01-07", "2099-01-14", "2099-01-21", "2099-01-28"],
    earlyUntil: "2099-01-07T16:59:59Z",
    enrollmentUntil: "2099-01-07T17:00:00Z",
  };
  expect(
    (
      await request.post(admin, {
        headers,
        data: { action: "save", cycle, activate: true },
      })
    ).status(),
  ).toBe(200);
  await page.goto("/classes/movement-foundations?utm_campaign=january");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "קורס תנועה לבוגרים",
  );
  await expect(page.getByRole("radio")).toHaveCount(10);
  await expect(page.getByLabel("שם הורה")).toHaveCount(0);
  await expect(page.getByText(/מקומות פנויים: 10 מתוך 10/)).toBeVisible();
  expect((await request.get(admin)).status()).toBe(401);
  expect(
    (
      await request.post(api, {
        data: {
          cycleId: january.id,
          fullName: "משתתפת לדוגמה",
          phone: "0500000999",
          email: "test@example.test",
        },
      })
    ).status(),
  ).not.toBe(200);
  await page.route("https://sandboxapi.grow.link/payment/**", (route) =>
    route.fulfill({ body: "Fixture checkout" }),
  );
  await page.getByLabel("שם מלא", { exact: true }).fill("משתתפת בדיקה");
  await page.getByLabel("טלפון", { exact: true }).fill("0500000999");
  await page.getByLabel("אימייל", { exact: true }).fill("test@example.test");
  for (const radio of await page
    .locator('input[type="radio"][value="no"]')
    .all())
    await radio.check();
  for (const checkbox of await page
    .locator("#registration input[type=checkbox]")
    .all())
    await checkbox.check();
  await page.getByRole("button", { name: "המשך לתשלום · 300 ₪" }).click();
  await expect(page).toHaveURL("https://sandboxapi.grow.link/payment/1");
});
test("cohort pricing, shared inventory, verified sale, receipt and waiting list", async ({
  request,
}) => {
  const login = await request.post("/api/admin/login", {
    form: { username: "fixture-admin", password: "fixture-password" },
    maxRedirects: 0,
  });
  const headers = { Cookie: login.headers()["set-cookie"].split(";")[0] };
  const cycle = {
    ...january,
    id: "qa-2099",
    dates: ["2099-01-07", "2099-01-14", "2099-01-21", "2099-01-28"],
    capacity: 2,
    earlyLimit: 1,
    earlyUntil: "2099-01-01T00:00:00Z",
    enrollmentUntil: "2099-01-07T16:00:00Z",
  };
  expect(
    (
      await request.post(admin, {
        headers,
        data: { action: "save", cycle, activate: true },
      })
    ).status(),
  ).toBe(200);
  const { revision } = await (await request.get(api)).json();
  const payload = (n: number, tier: string, amount: number) => ({
    revision,
    attempt: randomUUID(),
    cycleId: cycle.id,
    fullName: "בדיקת תנועה",
    phone: "050000000" + n,
    email: "test@example.test",
    answers: Array(5).fill("no"),
    health: true,
    terms: true,
    cycleTerms: true,
    tier,
    amount,
    utm: { utm_campaign: "january" },
  });
  const first = payload(1, "early", 300);
  expect(
    (await request.post(api, { data: { ...first, amount: 320 } })).status(),
  ).toBe(409);
  expect(
    (await request.post(api, { data: { ...first, terms: false } })).status(),
  ).toBe(400);
  const response = await request.post(api, { data: first });
  expect(response.status()).toBe(200);
  const checkout = await response.json();
  expect(
    (await (await request.post(api, { data: first })).json()).checkoutReference,
  ).toBe(checkout.checkoutReference);
  const process = await (
    await request.get(fixture + "/__test__/process/1")
  ).json();
  expect(process.form.sum).toBe("300");
  expect(process.form.chargeType).toBe("1");
  expect(process.form.cField1).toBe(checkout.checkoutReference);
  const status = () =>
    request.get(
      "/api/classes/dubnov-kids/quick-payment/status/" +
        checkout.checkoutReference,
      { headers: { Authorization: "Bearer " + checkout.statusAccessToken } },
    );
  await request.get(
    "/classes/movement-foundations/complete?reference=" +
      checkout.checkoutReference,
  );
  expect((await (await status()).json()).status).toBe("pending_payment");
  const attempts = await Promise.all(
    [2, 3].map((n) => request.post(api, { data: payload(n, "regular", 320) })),
  );
  expect(attempts.map((r) => r.status()).sort()).toEqual([200, 409]);
  expect(
    (await (await request.get(fixture + "/__test__/process/2")).json()).form
      .sum,
  ).toBe("320");
  expect((await (await request.get(api)).json()).free).toBe(0);
  const wait = { ...payload(4, "regular", 320), waitlist: true };
  for (let i = 0; i < 2; i++)
    expect(
      (await (await request.post(api, { data: wait })).json()).waitlisted,
    ).toBe(true);
  const notify = new URL(process.form.notifyUrl),
    invoice = new URL(process.form.invoiceNotifyUrl);
  await request.post(fixture + "/__test__/pay", {
    data: { processId: "1", amount: "320" },
  });
  expect((await request.post(notify.pathname + notify.search)).status()).toBe(
    503,
  );
  expect((await (await status()).json()).status).toBe("pending_payment");
  await request.post(fixture + "/__test__/pay", {
    data: { processId: "1", amount: "300" },
  });
  for (let i = 0; i < 2; i++)
    expect((await request.post(notify.pathname + notify.search)).status()).toBe(
      200,
    );
  expect(
    (
      await request.post(invoice.pathname + invoice.search, {
        data: {
          processId: "1",
          transactionId: "FIXTURE-1",
          invoiceNumber: "TEST-300",
        },
      })
    ).status(),
  ).toBe(200);
  expect(await (await status()).json()).toMatchObject({
    status: "paid",
    amount: 300,
    receiptNumber: "TEST-300",
  });
  const { purchases } = await (
    await request.get("/api/admin/purchases", { headers })
  ).json();
  expect(
    purchases.filter((p: { status: string }) => p.status === "paid"),
  ).toHaveLength(1);
  expect(
    purchases.find((p: { status: string }) => p.status === "paid"),
  ).toMatchObject({
    course: {
      activityId: "movement-foundations",
      cycleId: cycle.id,
      tier: "early",
    },
    utm: { utm_campaign: "january" },
  });
  const { cycles } = await (await request.get(admin, { headers })).json();
  const saved = cycles.find((c: { id: string }) => c.id === cycle.id);
  expect(saved.waiting).toHaveLength(1);
  expect(saved.occupied).toBe(2);
  expect(saved.verifiedPayments).toBe(1);
  expect(
    (
      await request.post(admin, {
        headers,
        data: { action: "remove", cycleId: cycle.id, id: saved.waiting[0].id },
      })
    ).status(),
  ).toBe(200);
});
