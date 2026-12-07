import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { quickPaymentQuote, parseQuickPaymentInput } from "@/lib/dubnov-quick-payment";
import { parseGrowQuickPaymentConfig, validateGrowHostedPaymentUrl } from "@/lib/grow-quick-payment-config";

const fixture = "http://127.0.0.1:4012";
const healthMarker = "SYNTHETIC_HEALTH_UPDATE_ONLY";
const registration = {
  plan: "monthly", fullName: "דורון", dateOfBirth: "2016-03-12",
  guardianName: "הורה בדיקה", guardianPhone: "0501111111", phone: "0501111111", email: "fixture@example.test",
  emergencyContactName: "איש בדיקה", emergencyContactPhone: "0502222222",
  compliance: {
    healthDeclarationCompleted: true, termsAccepted: true, guardianConsent: true,
    healthAnswers: { q1: "no", q2: "no", q3: "no", q4: "no", q5: "no" },
    guardianName: "הורה בדיקה", guardianPhone: "0501111111", healthDeclarationVersion: "dubnov-kids-2026-09-short-v1",
    healthDeclarationAcceptedAt: "2026-09-01T10:00:00Z", healthDeclarationStatus: "completed",
    termsAcceptedAt: "2026-09-01T10:00:00Z", termsVersion: "dubnov-kids-2026-09-v1"
  }
};

function validInput() {
  return { childName: "דורון", guardianPhone: "0501111111", dateOfBirth: "2016-03-12", month: "2026-10", sessions: 3, healthStatus: "unchanged", healthUpdate: "", healthConfirmed: true, idempotencyKey: randomUUID() };
}

async function rawRecord(request: APIRequestContext, reference: string) {
  const response = await request.post(fixture, { data: ["HGETALL", "pushtakim:checkout:" + reference] });
  const values = (await response.json()).result as string[];
  const record: Record<string, string> = {};
  for (let i = 0; i < values.length; i += 2) record[values[i]] = values[i + 1];
  return record;
}

function localCallback(value: string) {
  const url = new URL(value);
  expect(url.origin).toBe("https://quick-payment-tests.example.test");
  return url.pathname + url.search;
}

test("price validation uses the server tariff and rejects invalid quantities or incomplete confirmation", () => {
  expect(quickPaymentQuote("דורון", "2026-10", 3).total).toBe(270);
  expect(quickPaymentQuote("דורון", "2026-10", 3).description).toMatch(/דורון.*אוקטובר.*3.*270/);
  for (const count of [0, -1, 1.5, 32, NaN, Infinity]) expect(() => quickPaymentQuote("דורון", "2026-10", count)).toThrow();
  for (const input of [
    { ...validInput(), month: "2026-13" }, { ...validInput(), sessions: "3" }, { ...validInput(), healthConfirmed: false },
    { ...validInput(), healthStatus: "changed", healthUpdate: "" }, { ...validInput(), healthUpdate: "unexpected note" }
  ]) expect(parseQuickPaymentInput(input)).toBeNull();
});

test("sandbox configuration cannot reach a live payment page or production callbacks", () => {
  const config = { GROW_QUICK_PAYMENT_ENABLED: "true", GROW_API_ORIGIN: "https://sandboxapi.grow.link", GROW_PAYMENT_MODE: "sandbox", GROW_CALLBACK_ORIGIN: "https://quick-payment-tests.example.test", GROW_USER_ID: "fixture-user", GROW_PAGE_CODE: "fixture-page", GROW_VAT_TYPE: "3" };
  expect(parseGrowQuickPaymentConfig(config)?.mode).toBe("sandbox");
  expect(parseGrowQuickPaymentConfig({ ...config, VERCEL_ENV: "preview", GROW_PAYMENT_MODE: "live", GROW_API_ORIGIN: "https://secure.meshulam.co.il" })).toBeNull();
  for (const override of [
    { GROW_QUICK_PAYMENT_ENABLED: "false" }, { GROW_PAYMENT_MODE: "" },
    { GROW_API_ORIGIN: "https://pay.grow.link" }, { GROW_CALLBACK_ORIGIN: "https://pushtakim.co.il" },
    { GROW_CALLBACK_ORIGIN: "https://www.pushtakim.co.il" }, { GROW_CALLBACK_ORIGIN: "http://localhost:3012" },
    { GROW_CALLBACK_ORIGIN: "https://user:password@quick-payment-tests.example.test" }
  ]) expect(parseGrowQuickPaymentConfig({ ...config, ...override })).toBeNull();
  expect(validateGrowHostedPaymentUrl("https://sandboxapi.grow.link/payment/fixture", "sandbox")).toBe(true);
  expect(validateGrowHostedPaymentUrl("https://sandbox.meshulam.co.il/far?l=fixture", "sandbox")).toBe(true);
  expect(validateGrowHostedPaymentUrl("https://pay.grow.link/fixture", "sandbox")).toBe(false);
  expect(validateGrowHostedPaymentUrl("https://secure.meshulam.co.il/fixture", "sandbox")).toBe(false);
});

test("synthetic Doron: three October sessions are 270 ILS, with no repeat questionnaire and verified tracking", async ({ page, request, context }) => {
  await request.post(fixture + "/__test__/reset");
  const rootResponse = await request.post("/api/classes/dubnov-kids/checkout", { data: registration });
  expect(rootResponse.ok()).toBeTruthy();
  const rootReference = (await rootResponse.json()).checkoutReference as string;
  const original = await rawRecord(request, rootReference);
  expect(JSON.parse(original.healthAnswers).q1).toBe("no");

  // Missing/incomplete registrations cannot bypass the first registration.
  expect((await request.post("/api/classes/dubnov-kids/quick-payment", { data: { ...validInput(), guardianPhone: "0509999999" } })).status()).toBe(400);
  const incomplete = await request.post("/api/classes/dubnov-kids/checkout", { data: { ...registration, fullName: "ילד ללא שאלון", compliance: { ...registration.compliance, healthAnswers: {} } } });
  expect(incomplete.ok()).toBeTruthy();
  const incompleteLookup = await request.post("/api/classes/dubnov-kids/quick-payment", { data: { ...validInput(), childName: "ילד ללא שאלון" } });
  expect(incompleteLookup.status()).toBe(400);
  expect((await incompleteLookup.json()).code).toBe("registration_required");

  const capturedResponses: Array<{ body: Record<string, unknown>; input: Record<string, unknown> }> = [];
  // Capture the actual server response before the browser leaves this origin.
  // CDP response bodies can disappear during a cross-origin payment redirect.
  await page.route("**/api/classes/dubnov-kids/quick-payment", async route => {
    const response = await route.fetch();
    capturedResponses.push({ body: await response.json(), input: route.request().postDataJSON() });
    await route.fulfill({ response });
  });
  await page.route("https://sandboxapi.grow.link/payment/**", async route => {
    const id = new URL(route.request().url()).pathname.split("/").pop();
    const providerProcess = await (await request.get(fixture + "/__test__/process/" + id)).json();
    await route.fulfill({ contentType: "text/html", body: "<title>Fixture hosted payment</title><main>" + providerProcess.form.total + " ILS</main>" });
  });
  await page.goto("/classes/dubnov-kids");
  const renewalLink = page.getByRole("link", { name: /חידוש מנוי חודשי.*320/ });
  await expect(renewalLink).toHaveAttribute("href", "/dubnov");
  await page.getByRole("link", { name: /תשלום על אימונים בודדים.*90/ }).click();
  await expect(page.getByRole("heading", { name: "תשלום על אימונים בודדים" })).toBeVisible();
  await expect(page.locator("output")).toContainText("90 ₪ × 1");
  await page.getByLabel("חודש התשלום").fill("2026-10");
  await page.getByLabel("מספר אימונים חד־פעמיים").fill("3");
  await expect(page.locator("output")).toHaveText("90 ₪ × 3 אימונים = 270 ₪");
  expect(await page.locator("main input[type=radio], main textarea").count()).toBe(0);
  await page.getByLabel("שם הילד/ה כפי שנרשם").fill("דורון");
  await page.getByLabel("תאריך לידה של הילד/ה").fill("2016-03-12");
  await page.getByLabel("טלפון ההורה שנמסר בהרשמה").fill("0501111111");
  await page.getByLabel("אני מאשר/ת שלא חל שינוי במידע הבריאותי שנמסר בהרשמה.").check();
  const created = page.waitForResponse(r => r.url().endsWith("/api/classes/dubnov-kids/quick-payment") && r.request().method() === "POST");
  await page.getByRole("button", { name: "לתשלום מאובטח ב־Grow · 270 ₪" }).click();
  const createdResponse = await created, body = capturedResponses[capturedResponses.length - 1].body;
  expect(createdResponse.status(), String(body.error || "") + " " + String(body.code || "")).toBe(200);
  await page.waitForURL("https://sandboxapi.grow.link/payment/**");
  await expect(page.locator("body")).toContainText("270 ILS");
  const provider = await (await request.get(fixture + "/__test__/process/1")).json();
  expect(provider.form.total).toBe(270);
  expect(provider.form.unitPrice).toBe(90);
  expect(provider.form.quantity).toBe(3);
  expect(provider.form.title).toMatch(/דורון.*אוקטובר.*3.*270/);
  expect(JSON.stringify(provider.form)).not.toContain(healthMarker);
  expect(JSON.stringify(provider.form)).not.toContain("healthAnswers");
  expect(body).not.toHaveProperty("processToken");
  expect(body).not.toHaveProperty("processId");
  expect(body).not.toHaveProperty("callbackKey");
  const reference = body.checkoutReference as string;
  let payment = await rawRecord(request, reference);
  expect(payment.registrationId).toBe(rootReference);
  expect(payment.classMonth).toBe("2026-10");
  expect(payment.sessionCount).toBe("3");
  expect(payment.price).toBe("270");
  expect(payment.status).toBe("pending_payment");
  expect(JSON.parse(payment.healthAnswers)).toEqual({});

  // Browser-supplied prices cannot change the sum, and a double submit reuses the same process.
  const submitted = capturedResponses[0].input;
  const replay = await request.post("/api/classes/dubnov-kids/quick-payment", { data: { ...submitted, price: 1, amount: 1, unitPrice: 1 } });
  expect(replay.ok()).toBeTruthy();
  expect((await replay.json()).checkoutReference).toBe(reference);
  expect((await (await request.get(fixture + "/__test__/process/2")).json()).processId).toBeUndefined();

  const notify="/api/payments/make/notify";
  const headers={Authorization:"Bearer local-fixture-notification-secret-32chars"};
  const data={orderId:reference,linkId:"1",status:"paid",amountAgorot:27000,currency:"ILS",transactionId:"FIXTURE-1"};
  expect((await request.post(notify,{data})).status()).toBe(401);
  await page.goto(localCallback(provider.form.successUrl));
  await expect(page.getByRole("status")).toContainText("ממתין");
  for(const bad of [{currency:"USD"},{amountAgorot:26900},{linkId:"other"},{status:"pending"}]){
    expect((await request.post(notify,{headers,data:{...data,...bad}})).ok()).toBe(false);
    expect((await rawRecord(request,reference)).status).toBe("pending_payment");
  }
  expect((await request.post(notify,{headers,data:{...data,status:"cancelled"}})).status()).toBe(200);
  expect((await rawRecord(request,reference)).status).toBe("pending_payment");
  for(let i=0;i<2;i++)expect((await request.post(notify,{headers,data})).status()).toBe(200);
  expect((await request.post(notify,{headers,data:{...data,transactionId:"wrong",receiptNumber:"FIXTURE-270"}})).status()).toBe(409);
  expect((await request.post(notify,{headers,data:{...data,receiptNumber:"FIXTURE-270"}})).status()).toBe(200);
  expect((await rawRecord(request,reference)).paymentMatchMethod).toBe("grow-make");
  await page.reload();
  await expect(page.getByRole("status")).toContainText("התשלום אושר");
  await expect(page.getByText("מספר קבלה: FIXTURE-270")).toBeVisible();

  // A short medical update is stored before payment without changing the original answers.
  await page.goto("/classes/dubnov-kids/quick-payment?month=2026-10&sessions=3");
  await page.getByLabel("שם הילד/ה כפי שנרשם").fill("דורון");
  await page.getByLabel("תאריך לידה של הילד/ה").fill("2016-03-12");
  await page.getByLabel("טלפון ההורה שנמסר בהרשמה").fill("0501111111");
  await page.getByRole("button", { name: "חל שינוי במידע הבריאותי? לעדכון קצר" }).click();
  await page.getByLabel("מה השתנה מאז ההרשמה?").fill(healthMarker);
  await page.getByLabel("אני מאשר/ת שהעדכון הבריאותי שמסרתי נכון ומלא.").check();
  const updateResponse = page.waitForResponse(r => r.url().endsWith("/api/classes/dubnov-kids/quick-payment") && r.request().method() === "POST");
  await page.getByRole("button", { name: "לתשלום מאובטח ב־Grow · 270 ₪" }).click();
  await updateResponse;
  const updated = capturedResponses[capturedResponses.length - 1].body;
  await page.waitForURL("https://sandboxapi.grow.link/payment/**");
  expect((await rawRecord(request, String(updated.checkoutReference))).status).toBe("pending_payment");
  expect(await rawRecord(request, rootReference)).toEqual(original);
  const secondProvider = await (await request.get(fixture + "/__test__/process/2")).json();
  expect(JSON.stringify(secondProvider.form)).not.toContain(healthMarker);
  expect((await request.get("/api/admin/dubnov-kids/quick-payments/" + String(updated.checkoutReference))).status()).toBe(401);
  const publicStatus = await request.get("/api/classes/dubnov-kids/quick-payment/status/" + reference, { headers: { Authorization: "Bearer " + body.statusAccessToken } });
  expect(publicStatus.ok()).toBeTruthy();expect(await publicStatus.text()).not.toContain(healthMarker);
  expect((await request.get("/api/classes/dubnov-kids/quick-payment/status/" + reference)).status()).toBe(401);

  const login = await request.post("/api/admin/login", { form: { username: "fixture-admin", password: "fixture-password" }, maxRedirects: 0 });
  expect(login.status()).toBe(303);
  const cookie = login.headers()["set-cookie"].split(";")[0], cookieValue = cookie.slice(cookie.indexOf("=") + 1);
  const health = await request.get("/api/admin/dubnov-kids/quick-payments/" + String(updated.checkoutReference), { headers: { Cookie: cookie } });
  expect(health.headers()["cache-control"]).toContain("no-store");
  const healthData = await health.json();
  expect(healthData.healthUpdate).toBe(healthMarker);
  expect(healthData.registrationId).toBe(rootReference);
  expect(healthData).not.toHaveProperty("processToken");
  expect(healthData).not.toHaveProperty("callbackKey");
  const adminPurchases = await (await request.get("/api/admin/purchases", { headers: { Cookie: cookie } })).json();
  expect(adminPurchases.purchases.find((p: { checkoutReference: string }) => p.checkoutReference === reference).statusAccessToken).toBeUndefined();

  await context.addCookies([{ name: "pt_admin_session", value: cookieValue, domain: "127.0.0.1", path: "/", secure: false, httpOnly: true }]);
  const adminLoaded = page.waitForResponse(r => r.url().endsWith("/api/admin/purchases"));
  await page.goto("/admin");
  expect((await adminLoaded).status()).toBe(200);
  await page.getByLabel("חודש למעקב").fill("2026-10");
  await expect(page.getByLabel("חודש למעקב")).toHaveValue("2026-10");
  await expect(page.getByRole("button", { name: "צפייה בטופס ובעדכון" })).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "דובנוב — תשלומים מהירים" })).toBeVisible();
  const receiptRow = page.getByRole("table", { name: "תשלומים על אימונים בודדים בדובנוב" }).getByRole("row").filter({ hasText: "FIXTURE-270" });
  await expect(receiptRow).toHaveCount(1);
  await expect(receiptRow).toContainText("דורון");
  await expect(page.getByRole("cell").filter({ hasText: /90\s*₪\s*×\s*3\s*=\s*270\s*₪/ })).toHaveCount(2);
  await page.getByRole("button", { name: "צפייה בטופס ובעדכון" }).first().click();
  await expect(page.getByText(healthMarker, { exact: true })).toBeVisible();
  // Existing monthly renewal remains the same redirect.
  const renewal = await request.get("/dubnov", { maxRedirects: 0 });
  expect(renewal.status()).toBe(307);
  expect(renewal.headers().location).toBe("https://pay.grow.link/MTAzMDM2~dfda365100439cc8523c2a9657641c2b-MzkzMTgxNw");
});

test("a family without a completed registration reaches the first registration form", async ({ page, request }) => {
  await request.post(fixture + "/__test__/reset");
  await page.goto("/classes/dubnov-kids/quick-payment");
  await page.getByLabel("שם הילד/ה כפי שנרשם").fill("משפחת בדיקה");
  await page.getByLabel("תאריך לידה של הילד/ה").fill("2016-03-12");
  await page.getByLabel("טלפון ההורה שנמסר בהרשמה").fill("0509999999");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /לתשלום מאובטח ב־Grow/ }).click();
  await expect(page).toHaveURL(/\/classes\/dubnov-kids#registration-required$/);
  await expect(page.locator("#registration-required")).toBeVisible();
  await expect(page.locator("form input[type=radio]")).toHaveCount(10);
  await expect(page.getByRole("heading", { name: "כללי השתתפות ותשלום" })).toBeVisible();
  expect((await (await request.get(fixture + "/__test__/process/1")).json()).processId).toBeUndefined();
});

test("trial products share eligibility; remaining sessions and credit come from registration history",async({request})=>{
  await request.post(fixture+"/__test__/reset");
  const root=await request.post("/api/classes/dubnov-kids/checkout",{data:{...registration,intakeOnly:true}});
  expect(root.ok()).toBe(true);
  const url="/api/classes/dubnov-kids/quick-payment";
  const input={...validInput(),product:"trial70",sessions:1,expectedTotal:70};
  expect((await request.post(url,{data:{...input,sessions:2}})).status()).toBe(409);
  expect((await request.post(url,{data:{...input,amount:1,expectedTotal:1}})).status()).toBe(409);
  const quote=await request.post(url,{data:{...input,product:"intro120",operation:"quote"}});
  expect((await quote.json()).amount).toBe(120);
  const created=await request.post(url,{data:input});expect(created.ok()).toBe(true);
  expect((await created.json()).amount).toBe(70);
  expect((await request.post(url,{data:{...input,product:"intro120",expectedTotal:120,idempotencyKey:randomUUID()}})).status()).toBe(409);
  expect((await request.post("/api/classes/dubnov-kids/checkout",{data:{...registration,plan:"trial"}})).status()).toBe(409);
  const {trainingQuote,occupiedTrainingPlaces}=await import("@/lib/training-price");
  const saved={...registration,checkoutReference:"initial",ticketType:"dubnov-kids",status:"pending_payment"} as unknown as import("@/lib/checkout-intents").CheckoutIntent;
  const purchase={...saved,registrationId:"initial",trainingProduct:"single" as const,status:"paid" as const,classMonth:"2026-10"};
  expect(occupiedTrainingPlaces([purchase,purchase],"2026-10")).toBe(1);
  expect(occupiedTrainingPlaces([purchase],"2026-09")).toBe(0);
  const dates=["2026-10-07","2026-10-14","2026-10-21","2026-10-28"];
  expect(trainingQuote("prorated","2026-10",1,saved,[],"2026-10-10",dates).total).toBe(240);
  expect(trainingQuote("prorated","2026-10",1,saved,[{...saved,classMonth:"2026-10",classPlan:"trial",price:120,status:"paid"}],"2026-10-10",dates).total).toBe(120);
});

test("quota, outage and missing link preserve the pending order for reconciliation",async({request})=>{
  for(const [mode,reason] of [["quota","MAKE_LIMIT"],["unavailable","MAKE_UNAVAILABLE"],["no-link","MAKE_MAPPING"]]){
    await request.post(fixture+"/__test__/reset");
    expect((await request.post("/api/classes/dubnov-kids/checkout",{data:registration})).ok()).toBe(true);
    await request.post(fixture+"/__test__/make-failure",{data:{mode}});
    const input=validInput(), url="/api/classes/dubnov-kids/quick-payment";
    const response=await request.post(url,{data:input});
    expect(response.status()).toBe(502);expect((await response.json()).code).toBe(reason);
    expect((await request.post(url,{data:input})).status()).toBe(409);
    expect((await request.post(url,{data:{...input,idempotencyKey:randomUUID()}})).status()).toBe(409);
    const refs=await (await request.post(fixture,{data:["LRANGE","pushtakim:checkout:refs",0,-1]})).json();
    const [order]=refs.result.filter((r:string)=>r.startsWith("PT-DUBNOV-"));
    expect(await rawRecord(request,order)).toMatchObject({status:"pending_payment",growPaymentStatus:reason});
  }
});
