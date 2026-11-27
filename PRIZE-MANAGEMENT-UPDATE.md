# Onboard Claw — Prize Management update

This package combines the Shopify embedded admin project with the V12 storefront backend source. It adds a Shopify-authenticated Prize Management page at **Shopify Admin → Apps → Onboard Claw → Prize Manager**.

## What's included

- Shopify-admin authentication on the Prize Manager loader and action.
- Editable prize labels, percentage (before any codes exist), draw weights and maximum wins.
- Inventory display: total, available, and assigned one-use codes, plus wins awarded.
- Shopify Admin GraphQL provisioning of unique one-use percentage discount codes.
- Codes are inserted into the V12 PostgreSQL `prize_codes` table only after Shopify confirms bulk imports.
- Campaign draw locking while prize settings are saved.
- Existing V12 backend and Shopify customer integration source retained.

## Important safety notes

- Provisioning creates real discounts in Shopify. Verify percentages, dates and quantities before clicking **Create Shopify codes**.
- A tier that already has codes cannot have its percentage changed in this version. This avoids old codes retaining a different discount value.
- Existing prize tier IDs are preserved; adding/removing tiers is deliberately blocked in this first admin release.
- A Shopify discount can be created before a bulk import failure. If the UI reports a Shopify import error or timeout, inspect Shopify Admin → Discounts before retrying. Do not blindly retry; that could create duplicate discount objects.
- This update does not delete plays, assigned codes, customers or existing prize records.
- The admin page uses the authenticated Shopify session and does not introduce a separate password.
- The prize DB reads `backend-v12-test/.env` from the Shopify app project root. Keep that file local and private.

## Installation / merge

1. Back up the current Shopify project and V12 database.
2. Extract this package over a copy of your Shopify app project, or copy the changed `app/` files, `backend-v12-test/` source, `shopify.app.toml`, and this README into your working project.
3. Preserve your existing local `backend-v12-test/.env`. This ZIP intentionally does not include `.env` or `node_modules`.
4. Ensure `backend-v12-test/.env` contains the existing V12 settings: `DATABASE_URL`, `DATABASE_SSL`, `CAMPAIGN_ID` (optional; defaults to `black-friday-2026`), and the backend's other required settings. Do not copy secrets into the Shopify app root.
5. Install dependencies if needed:
   - From the Shopify app root: `npm install`
   - From `backend-v12-test`: `npm install`
6. The app config adds the Shopify `write_discounts` scope. Restart `shopify app dev` and approve the requested scope update when Shopify prompts.
7. Start the V12 backend as usual. The app admin reads the same PostgreSQL database directly; it does not need a second database.
8. Run the app and open **Apps → Onboard Claw → Prize Manager**.

## Current limitations

- The campaign identifier comes from `CAMPAIGN_ID` in `backend-v12-test/.env`, or defaults to `black-friday-2026`.
- Provisioning uses the start/end dates entered for that code batch. This version does not yet persist or edit campaign dates centrally.
- Each tier can be provisioned once. Additional top-ups / re-provisioning are intentionally blocked until a reconciliation workflow is added.
- Existing tiers can be edited, but tier creation/removal and bulk disable are not yet exposed.
- Shopify discount creation and database writes cannot be one distributed transaction. The UI therefore blocks repeat provisioning once codes exist and warns to inspect Shopify after partial failures.

## Validation

Source files are included without dependencies. Run `npm run typecheck` and `npm run build` in the Shopify app project, and `npm run check` / `npm test` in `backend-v12-test` before deployment. Test on a duplicate Shopify theme/store first.
