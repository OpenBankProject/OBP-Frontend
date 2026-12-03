/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { expect, test } from '@playwright/test';
import { authFile } from './support/users';

// The supervisor's stories: the dashboard with its exports, and the audit chains.

test.describe('Supervisor', () => {
	test.use({ storageState: authFile('staff') });

	test('US-26 see the whole ecosystem', async ({ page }) => {
		await page.goto('/staff/dashboard', { waitUntil: 'networkidle' });
		const counts = page.getByTestId('dashboard-counts');
		await expect(counts).toContainText('Participants by stage');
		await expect(counts).toContainText('Participants by kind');
		await expect(counts).toContainText('Reports');
		await expect(page.getByTestId('dashboard-participants')).toBeVisible();
		await expect(page.getByTestId('dashboard-failed')).toBeVisible();

		// Exports for the regulator's own analysis
		const participants = await page.request.get('/staff/dashboard/participants.csv');
		expect(participants.status()).toBe(200);
		expect((await participants.text()).split(/\r?\n/)[0]).toBe(
			'participant_id,legal_name,category,stage,space_id,valid_reports,runs_last_30_days,last_run_at,open_submissions'
		);
		const failed = await page.request.get('/staff/dashboard/failed-tests.csv');
		expect((await failed.text()).split(/\r?\n/)[0]).toBe('test_id,participants,failures');
		const everything = await page.request.get('/staff/dashboard/dashboard.json');
		expect(await everything.json()).toHaveProperty('counted_at');
	});

	test('US-27 trust the record', async ({ page }) => {
		await page.goto('/staff/audit', { waitUntil: 'networkidle' });
		await expect(page.getByTestId('audit-root')).toBeVisible();
		await page.getByTestId('audit-check').click();
		await expect(page.getByTestId('audit-check-result')).toContainText(/^Intact\./, { timeout: 60_000 });

		// Sealing gives one hash to keep outside OBP-API.
		await page.getByTestId('audit-seal').click();
		await expect(page.getByTestId('audit-sealed-hash')).toHaveText(/\S{16,}/);
	});

	test.fixme('US-27 seal the chains on a timetable', async () => {
		// Not built yet. When it is: the root chain is sealed by itself at the set times, and each seal's hash is kept
		// outside OBP-API without a person pressing "Seal now".
	});
});

test.describe('Supervisor, without the Roles', () => {
	test.use({ storageState: authFile('participant') });

	test('US-26 the exports need the dashboard Roles', async ({ page }) => {
		const response = await page.request.get('/staff/dashboard/participants.csv');
		expect(response.status()).toBe(403);
		expect(await response.text()).toContain('The dashboard needs the Roles');
	});
});
