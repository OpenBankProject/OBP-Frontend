# OBP Hub

The front page of an Open Bank Project installation, with a dashboard for the people who run it.

- **Anyone** sees the installation's applications, from OBP-API's Apps page, each with whether it is working now.
- **Staff** sign in and see the last 30 days: sign-ins, new users, API calls, apps, consents, and the busiest people, apps and APIs. They can download a monthly report as CSV.

The Hub keeps no data of its own. Every figure is read from OBP-API with the signed-in User's token, and each panel needs its own Role:

| Panel | Role |
|---|---|
| Sign-ins | CanGetUserSignInCounts |
| New users | CanGetUserCounts |
| API calls | CanReadAggregateMetrics |
| Apps | CanGetConsumers |
| Consents | CanGetConsentCounts |
| Busiest people, apps and APIs | CanReadMetrics |

A User without a panel's Role can ask for it from the panel; an administrator accepts the request in the API Manager. The monthly report needs CanGetUserSignInCounts and CanGetUserCounts.

A sign-in is counted when an identity provider asks OBP-API to check a User's password and the password is right. OBP-OIDC does this, and so does Keycloak with the OBP user storage provider.

## Running it

Copy `.env.example` to `.env` and fill it in, then run `./start-dev.sh`. The Hub listens on port 5186. OBP-API lists it in its app directory as `public_obp_hub_url`.

## Forking it

The Hub is open source under the AGPL. An installation can run it as it is, change its look with `HUB_THEME` and `HUB_STYLESHEET_URL`, fork it to suit its own programme, or use a hub of its own instead.
