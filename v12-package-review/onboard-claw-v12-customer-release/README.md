# Onboard Claw Machine — V12 customer-facing storefront update (REVIEW CANDIDATE)

## What's included
- Storefront extension files based on **installed V6 app** + V9/V10 and approved V11.3 visual refinements
- Editable Suprapower/Overused heading and body text settings, atmospheric invite, centred mobile Perfect Break logo, smooth pendulum claw, blue perspective launch glow, larger centred capsule prize reveal
- Separate 16:9 desktop and 9:16 mobile video slots; no dev toolbar, upload controls, text editor or skip-animation buttons in customer view
- Shopify settings for each video URL and prize-text reveal timing before the end of the clip
- **No audio** added. No simulated prize selection in the live storefront.

## Missing latest animation exports — MUST READ
Only one new attachment was received with the current request: `REVEAL 2.mp4`, which is byte-for-byte identical to the earlier 3.03-second 9:16 `REVEAL(2).mp4`.
There is **no newly received longer confetti claw video** and **no new desktop 16:9 exports**.
Media supplied here are: approved earlier 9:16 reveal and claw (23 seconds), and previously available 16:9 reveal and claw (23.73 seconds), web-optimised. No confetti footage has been installed.
**Do not publish this package expecting the confetti animation**. Replace the video URLs with final exports when supplied.

## Installing into your existing Shopify app (NO REINSTALL)
1. Back up the existing V6 app source, database, and current app embed settings. Duplicate theme for QA.
2. Merge `shopify-extension` into the *existing* app repository and preserve its app identifiers and app proxy configuration. Do not create a new app.
3. **Backend prerequisite:** The V11/V12 frontend intentionally skips OTP and calls POST `/apps/onboard-claw/enter-direct`. Your installed V6 server **does not have this endpoint**. To enable the new flow, run the reviewed `backend-update-required-for-no-otp/migrations/v9-no-otp.sql` once, then merge and deploy `backend-update-required-for-no-otp/src/server.mjs` in the original backend repository. It keeps legacy OTP routes but adds direct entry. Test with a database copy first. Backend hosting/deployment is separate from Shopify CLI deployment.
4. In Shopify Admin > Content > Files, upload the four MP4s in `media-upload-to-shopify-files` (or substitute final versions) and set their resulting HTTPS URLs in the app embed settings. Use the current desktop end-frame and button asset URLs already configured in V6; mobile end frames and face are bundled in the extension.
5. Upload the fonts provided by your designer to Shopify Files or another approved HTTPS host, then paste font URLs into the app embed settings. Font files are intentionally not bundled in this archive.
6. Test on a development/staging store or an isolated staging app where appropriate. App embed updates affect themes using the installed app. Use a dedicated staging setup to prevent untested global changes.
7. From your existing app repo, use `shopify app deploy --no-release` to create an unreleased extension version, then release only after QA. Do not deploy using a fresh app identity.
8. Test live Klaviyo status, existing/new subscriber flow, promo timing, one play/email enforcement, rare prizes, unique codes, cart checkout, button alignment, mobile/desktop and reduced motion.

## Prize overlay timing
`Desktop prize reveal before end (s)` and `Mobile prize reveal before end (s)` default to 1.5 seconds. The overlay starts when the video has that much time left. If a new clip ends with extra confetti after capsule opening, **increase this lead value** in the app settings. This avoids recompiling the videos.

## Caveats
- Removing OTP weakens identity verification: anyone who enters another subscribed address may consume its attempt. A one-play/email server rule alone cannot prove ownership. Review your anti-abuse/rate-limit approach before launch.
- The backend migration modifies the current database schema and must be reviewed before applying.
- Customer HTML preview is intentionally a simulator; sample codes are invalid. It contains no dev buttons, but prize selection there is not authoritative. For exact font rendering in the standalone preview, place your original `Suprapower-Heavy.ttf` and `OverusedGrotesk-Roman.ttf` in the same folder as the downloaded HTML. Font files are not redistributed.
- The package is a source update, **not** a Shopify theme ZIP or one-click app installer. The real installed app is identified by its existing configuration and deployment credentials.
