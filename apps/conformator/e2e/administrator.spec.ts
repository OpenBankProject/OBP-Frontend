/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { expect, test } from '@playwright/test';
import { authFile } from './support/users';

// The administrator's stories. An administrator sets Conformator up once, in the API Manager; these tests check
// what /setup reports afterwards, so they need that setup done first (e2e/README.md).

const CENTRAL_ENTITIES = [
	'conformator_requirement',
	'conformator_suite',
	'conformator_test',
	'conformator_participant',
	'conformator_participant_decision',
	'conformator_report',
	'conformator_report_event'
];

test.describe('Administrator', () => {
	test.use({ storageState: authFile('staff') });

	test('US-01 set up the central space', async ({ page }) => {
		await page.goto('/setup', { waitUntil: 'networkidle' });
		await expect(page.getByTestId('setup-space-exists')).toHaveText('Yes');
		// The app creates its records' definitions by itself once it has its Scopes.
		for (const entity of CENTRAL_ENTITIES) {
			await expect(page.getByTestId(`setup-entity-${entity}`)).toContainText(`${entity}: Yes`);
		}
	});

	test('US-02 register the apps', async ({ page }) => {
		await page.goto('/setup', { waitUntil: 'networkidle' });
		const app = page.getByTestId('setup-platform-app');
		await expect(app).toContainText('Its Consumer holds every Scope it needs.');
		const scopeRows = app.locator('[data-testid^="setup-scope-"]');
		expect(await scopeRows.count()).toBeGreaterThan(0);
		for (const row of await scopeRows.all()) await expect(row).toContainText('Yes');
		// The runner's consumer id is known, so setting up a participant's space can grant the runner its Scopes.
		await expect(page.getByTestId('setup-runner')).not.toContainText('is not set');
		await expect(page.getByTestId('setup-signing')).toContainText('Reports are signed with key');
	});

	test('US-03 give staff their Roles in one go', async ({ page }) => {
		await page.goto('/setup', { waitUntil: 'networkidle' });
		await expect(page.getByTestId('setup-group-Conformator Staff')).toContainText('You hold all its Roles.');
		await expect(page.getByTestId('setup-group-Conformator Administrators')).toContainText('You hold all its Roles.');
	});
});

test.describe('Administrator, honest progress', () => {
	test.use({ storageState: authFile('participant') });

	test('US-04 see honestly what is left to set up', async ({ page }) => {
		// Someone with no staff Role must never see "Give the regulator's staff their Roles" as done. It was once seen
		// as done too early, after the earlier setup steps were finished, so this test matters most then.
		await page.goto('/prepare?for=admin', { waitUntil: 'networkidle' });
		await expect(page.getByTestId('start-step-staff')).not.toHaveAttribute('data-status', 'done');
	});
});
