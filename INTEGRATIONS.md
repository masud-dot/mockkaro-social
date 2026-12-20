# Integrations

## Neon
Provision a dedicated Neon database separately; this repository does not create resources. Apply the SQL migration and add `DATABASE_URL` as a GitHub Actions secret. Use SSL and a least-privilege role.

## Metricool
Confirm API availability and account entitlement directly with Metricool. Store credentials only in GitHub Actions secrets. The current code does not call Metricool endpoints yet.

## Meta
Create a Meta Developer App. Authorise only Pages and Instagram Professional accounts you own/manage. Configure the currently required products, least-privilege scopes, OAuth redirect URI and webhooks. Keep tokens server-side. Implement only documented, approved API operations. No scraping, automated follow requests or unsolicited bulk DMs.
