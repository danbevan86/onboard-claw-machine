# V12: Shopify Customers instead of Klaviyo

This backend build stores entrants as Shopify Customers using the Shopify Admin GraphQL API.

## Required Shopify app scopes

Add these scopes to the existing `[access_scopes]` `scopes` value in the main app's `shopify.app.toml`:

- `read_customers`
- `write_customers`

Preserve all existing scopes. Re-authorize/update the app installation after changing scopes so the offline Admin API token has the new permissions.

## Backend environment

Keep these values in the backend `.env` (never in theme assets or browser code):

- `SHOPIFY_SHOP`
- `SHOPIFY_CLIENT_ID` (Client ID from the Shopify Dev Dashboard)
- `SHOPIFY_API_VERSION`
- `SHOPIFY_API_SECRET` (Client Secret from the Shopify Dev Dashboard; also used to validate Shopify App Proxy signatures)

Remove the Klaviyo variables; they are no longer read:
- `KLAVIYO_PRIVATE_API_KEY`
- `KLAVIYO_LIST_ID`
- `KLAVIYO_REVISION`

Resend variables are also no longer needed because the V12 direct-entry route no longer sends OTP emails.

## Shopify token handling

The backend exchanges the Dev Dashboard Client ID and Client Secret at `POST /admin/oauth/access_token` using `grant_type=client_credentials`. It caches the returned Admin API token in memory and refreshes it five minutes before expiry. Do not configure or paste a manually generated Admin API token. This grant is intended for apps and stores in the same Shopify organization.

## Consent behaviour

- Every successful entry upserts a Shopify Customer by email.
- If the visitor ticks the marketing checkbox, the backend records `SUBSCRIBED` with `SINGLE_OPT_IN`.
- If the visitor leaves it unticked, the backend omits the consent field. This preserves the existing consent state for an existing customer; new customers are created without marketing consent.
- Game eligibility and one-play-per-email enforcement remain in PostgreSQL, independent of Shopify marketing consent.

A direct-entry email form does not verify control of the email address. Keep the consent wording clear and obtain appropriate consent under the laws applicable to your business.

## Database migration

For an existing V12 database, run `migrations/001_add_direct_entered_at.sql` once. It is idempotent and adds the column used by direct-entry sessions. The base `schema.sql` also includes the column for fresh installations.

## Deployment sequence

1. Back up the V12 backend and database.
2. Add the Shopify customer scopes to the main app configuration and update/re-authorize the app installation.
3. Set `SHOPIFY_CLIENT_ID` and `SHOPIFY_API_SECRET` from the Dev Dashboard; the backend obtains and refreshes its Admin API token using Shopify’s client credentials grant. Remove Klaviyo/Resend entries.
4. Deploy this backend update, restart it, and test an unchecked entry first. Verify the email appears under Shopify Admin > Customers with no marketing subscription.
5. Test with the checkbox ticked using a dedicated test address. Verify Shopify shows email marketing consent as subscribed.
6. Test an existing customer who is not subscribed with the checkbox unticked; their consent must remain unchanged.
7. Verify one-play-per-email and prize claims against the staging database before production.

Do not copy secrets into chat or commit `.env` files.
