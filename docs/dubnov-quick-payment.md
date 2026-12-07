# Dubnov quick payments

On `/classes/dubnov-kids`, existing families can choose **תשלום על אימונים בודדים** at ₪90 per session or **חידוש מנוי חודשי** at ₪320. The single-session link opens `/classes/dubnov-kids/quick-payment`. An unmatched or incomplete registration returns the family to the first-registration form with an option to correct the identifying details. The monthly link uses the existing `/dubnov` redirect.

## Merchant setup

New dynamic purchases on this branch use the official Grow connection in Make. Follow [the Sandbox setup guide](make/setup.md). Legacy process verification is retained for earlier records. No paid API credentials are required for the new route.

## Existing registrations and health

Identify the existing child with the child's exact registered name, birth date and guardian phone. Only a Dubnov registration with five saved health answers, completed health declaration, accepted terms and guardian consent qualifies. Legacy retries with the same identity link to the earliest completed declaration.

The original registration and answers are never overwritten. Each quick payment holds registrationId. A short no-change confirmation or a free-text update is saved separately in the existing private KV store before creating the Grow process. A changed condition is flagged for coach review before attendance. No health data is sent to Grow, added to a URL, saved in browser storage, or logged.

## Dynamic pricing and evidence

The Make checkout uses the stored registration, server-priced product and session month. Only a matched, authenticated Sandbox notification can settle the order. Returning from checkout reads the saved state. See [the scenario guide](make/setup.md) for the exact integration contract and remaining merchant verification.

## Admin

Open /admin, sign in, then use the דובנוב — תשלומים מהירים panel and its חודש למעקב selector. It shows child, month, sessions, amount, payment state, transaction and receipt IDs. צפייה בטופס ובעדכון reveals the private confirmation/update; פתיחת ההרשמה וההצהרה המקוריות opens the existing form viewer. Health endpoints check the admin session themselves and return private, no-store responses. No public health files or download links are created.

## Verification

The local Playwright suite uses a Make webhook fixture and disposable Redis. It checks both price tiers for introduction, remaining-session prices, a 270 ILS order, authenticated settlement, retries, receipt association, health privacy and the unchanged monthly redirect. Merchant OTP, native module output, notification authenticity, hosted price and provider-issued documents require a separate Sandbox run.
