/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { expect, test } from '@playwright/test';
import { authFile } from './support/users';

// Stories that are not built, or only partly built. Each test.fixme names what its test will check, so the test can
// be written when the story is built. Playwright lists them as skipped.

test.describe('Participant manager, not built yet', () => {
	test.fixme('US-13 let participants register themselves', async () => {
		// A firm applies on a public page with its legal name, category and first admin.
		// The application waits for a participant manager, who approves or refuses it with a reason.
		// An approved application becomes a participant with an Organisation and a space, as in US-10.
	});
});

test.describe('Participant developer, partly built', () => {
	test.use({ storageState: authFile('staff') });

	test('US-17 a suite can test an authorisation server', async ({ page }) => {
		await page.goto('/staff/suites', { waitUntil: 'networkidle' });
		await expect(page.locator('select[name="system_role"] option[value="authorisation_server"]')).toBeAttached();
		await expect(page.locator('select[name="api_family"] option[value="security"]')).toBeAttached();
	});

	test.fixme('US-17 test my authorisation server against FAPI', async () => {
		// A suite with openid:plan checks runs the OpenID Foundation's FAPI and OpenID Connect plan against an
		// authorisation server, and each check's result shows on the run page with a link to the suite's log.
	});
});

test.describe('Participant developer, not built yet', () => {
	test.fixme('US-18 test my fintech app', async () => {
		// An api_consumer system is tested against the reference bank: it creates a consent, reads accounts, handles a
		// revoked consent and an error. Until this is built, such tests come back blocked, saying why.
	});

	test.fixme("US-19 test my bank's consent screens end to end", async () => {
		// The runner opens the bank's own consent screens, logs in as a test customer and gives consent, and the run
		// goes on with the token it gets.
	});

	test.fixme('US-20 test against a partner', async () => {
		// Two participants pair their systems, directly or through an aggregator. A run plays the same journeys
		// between the two, and both participants see its results.
	});

	test.fixme('US-22 download my evidence', async () => {
		// A run's page offers all its evidence as one bundle, as PDF and as JSON or CSV, with the results, requests
		// and responses (tokens hidden), and the evidence files.
	});
});
