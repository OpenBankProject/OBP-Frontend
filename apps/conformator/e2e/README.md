# Conformator end-to-end tests

These tests drive Conformator in a browser, one user story at a time. Each test is named after its story, for example `US-16 test my API as often as I like`.

They run against services you have already started. They don't start Conformator, the runner, OBP-API or OBP-OIDC themselves. They do start the runner's fake bank twice, on ports 8443 and 8444, so nothing else may use those ports.

## The files

| File | Stories |
|---|---|
| `administrator.spec.ts` | US-01 to US-04: setting Conformator up |
| `catalogue.spec.ts` | US-05 to US-09: requirements, suites and tests |
| `journey.spec.ts` | US-10 to US-12, US-14 to US-16, US-21, US-23 to US-25, US-28: one participant, from registration to a signed report |
| `supervisor.spec.ts` | US-26 and US-27: the dashboard and the audit chains |
| `public.spec.ts` | US-28 and US-29: what anyone can see |
| `not-yet.spec.ts` | US-13, US-17 to US-20, US-22: stories not built yet, marked `test.fixme` |

`auth.setup.ts` logs each test user in once. The stories reuse those sessions.

The journey's tests depend on each other, so they run in order and stop at the first failure. Every run makes new records, named with a tag made from the time. Conformator has no way to delete them, so they build up.

## Before the first run

1. Start OBP-API, OBP-OIDC, Conformator and the runner, as `apps/conformator/README.md` says.
2. Create the three test users. They are ordinary OBP users:

   | User | Plays |
   |---|---|
   | `conf.e2e.staff` | catalogue editor, participant manager, reviewer and supervisor |
   | `conf.e2e.approver` | approver, kept apart from the reviewer |
   | `conf.e2e.participant` | the participant's first admin and its developer |

   Put their logins in `apps/conformator/.env.e2e`. Git ignores this file.

   ```
   E2E_BASE_URL=http://localhost:5185
   E2E_STAFF_USERNAME=conf.e2e.staff
   E2E_STAFF_PASSWORD=...
   E2E_APPROVER_USERNAME=conf.e2e.approver
   E2E_APPROVER_PASSWORD=...
   E2E_PARTICIPANT_USERNAME=conf.e2e.participant
   E2E_PARTICIPANT_PASSWORD=...
   ```

   If OBP-OIDC's sign-in page offers more than one authentication provider, set `E2E_OIDC_PROVIDER` to the one these users belong to.
3. As an administrator, do everything `/setup` asks for: the central space, both Platform Apps with their Scopes, the signing key and the staff Groups.
4. Log in to Conformator as `conf.e2e.staff` and ask to join both staff Groups on `/setup`. Then log in as `conf.e2e.approver` and ask to join "Conformator Staff". An administrator approves the requests in the API Manager.

`administrator.spec.ts` checks that steps 3 and 4 are done, so run it first when something fails early.

## Running them

From `apps/conformator`:

```
npm run test:e2e
npx playwright test e2e/public.spec.ts        # one file
npx playwright test -g "US-16"                # one story
npx playwright show-report                    # the last run's report
```

The journey waits for the runner, which looks for new runs every 15 seconds. A full run takes about ten minutes.

## A test to watch

`US-04` checks that the preparation page never shows "Give the regulator's staff their Roles" as done to someone who holds no staff Role. That step was once seen as done too early, after the earlier setup steps were finished. So if `US-04` fails, look there first.
