# Movement Foundations review

The adult draft is PR #4 on branch `codex/movement-foundations`, based on the unmerged shared payment work in PR #2. PR #2 itself is unchanged.

## Implemented and verified

The January 2027 course has four Wednesday meetings, 19:00–20:15, at Dubnov Garden. The regular cycle is ILS 320, Early Bird is ILS 300, and continuation is ILS 320. Both price tiers consume one shared capacity of ten.

The admin dashboard now includes ניהול חוגים ומחזורים with activity, cycle, registration and payment filters, verified revenue, pending seat reservations, waitlist contacts and removal, and cycle editing/creation. Dates, location, hours, prices, capacity and promotion settings are stored independently of display components.

Shared components include the existing health questions, sales database and serialization, admin authentication and private registration viewer, Grow HTTP client, server-side transaction verification, duplicate transaction prevention, invoice callback and payment status polling. Existing child flows remain covered by the regression suite.

The browser records page view, registration click and registration start through the existing gtag/dataLayer helper with an activity identifier only. Verified payments are counted server-side, once per settled transaction, in cohort metrics. UTM values are restricted campaign tags stored with the purchase. No medical answers are sent to Grow or analytics.

Validation completed for commit 17d9c4334b22123872bcd66fd72334260d368022 with typecheck, lint, production build and 16 Playwright tests across mobile and desktop. Tests use disposable Redis and a Grow HTTP fixture. The fixture covers 300 and 320, concurrent registrations for the last seat, duplicate checkout, wrong amount, duplicate payment notifications, receipt matching, pending thank-you returns, waitlist deduplication and admin authorization. GitHub Actions run 47522175969 also passed.

## Preview and launch dependencies

The verified Preview is https://puhtakim-site-19yu3gcnk-pushtakim.vercel.app/classes/movement-foundations . Its branch has explicit empty overrides for all inherited Redis/KV bindings. COURSE_STORAGE_ENABLED=false, COURSE_SANDBOX_CHECKOUT=false and GROW_QUICK_PAYMENT_ENABLED=false. GROW_PAYMENT_MODE=sandbox. Availability is displayed as unknown while the test database is missing.

A dedicated test database and Preview admin credentials must be connected before hosted registration testing. No dedicated database has been provisioned. The owner's existing Upstash integration currently offers paid plans requiring a plan choice. Do not connect this branch to the live database.

Grow support's reply confirms that the merchant's API service needs onboarding by the API department. It does not supply credentials or establish the webhook authentication contract. Required merchant values are GROW_USER_ID, GROW_PAGE_CODE and the correct GROW_VAT_TYPE. Set GROW_API_ORIGIN to the exact Sandbox origin Grow supplies and GROW_CALLBACK_ORIGIN to the Preview HTTPS origin used to begin checkout. Sandbox callbacks must reach /api/classes/payments/notify and /api/classes/payments/invoice while preserving deployment protection. The owner should ask Grow which authentication method its callbacks support. Generic webhook support alone does not resolve Vercel Authentication.

The fixed child ILS 320 link has no verified activity/cycle attribution. It is not connected to the adult flow. The implementation creates a one-time Light API process for the server-selected 300 or 320 amount using the same merchant integration. Merchant Sandbox behavior, issued receipt, document tax settings, and callback delivery remain to be validated with Grow. No real provider transaction has been completed.

## Decisions requiring review

The initial Early Bird allocation is all ten places and its provisional deadline is 6 January 2027 at 18:59:59 Israel time, immediately before the first meeting. Both are editable in administration.

The coach block uses generic team copy pending a specific coach introduction. The existing community photo fills the video area until a marketing video is supplied through lib/course-catalog.ts.

Pending purchases retain their capacity reservation indefinitely, including uncertain network outcomes. This preserves capacity if Grow later reports payment. Automatic expiry or administrative release must only be introduced with a provider reconciliation/cancellation procedure that prevents a late paid checkout from exceeding capacity. This is an operational item to resolve before opening registration publicly.

The current adult payment guard accepts Sandbox only and blocks Production. Production activation requires a separately reviewed configuration change after the merchant test passes. There is no recurring charge.

## Changed files

- `app/api/admin/course-cycles/route.ts`
- `app/api/classes/dubnov-kids/quick-payment/status/[reference]/route.ts`
- `app/api/classes/movement-foundations/route.ts`
- `app/api/classes/payments/invoice/route.ts`
- `app/api/classes/payments/notify/route.ts`
- `app/api/classes/payments/status/[reference]/route.ts`
- `app/classes/movement-foundations/complete/page.tsx`
- `app/classes/movement-foundations/page.tsx`
- `components/admin/admin-dashboard.tsx`
- `components/admin/course-cycles.tsx`
- `components/classes/course-registration.tsx`
- `components/classes/dubnov-quick-payment-result.tsx`
- `lib/checkout-config.ts`
- `lib/checkout-intents.ts`
- `lib/course-catalog.ts`
- `lib/course-enrollment.ts`
- `lib/dubnov-quick-payment-store.ts`
- `lib/grow-quick-payment.ts`
- `lib/sales-db.ts`
- `lib/verify-grow-quick-payment.ts`
- `playwright.quick-payment.config.ts`
- `tests/movement-foundations.spec.ts`
