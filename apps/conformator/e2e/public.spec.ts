/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { expect, test } from '@playwright/test';

// What anyone can see without logging in. The journey (journey.spec.ts) checks a real report; these tests check
// the public pages on their own.

test.describe('Anyone', () => {
	test('US-29 read what is tested', async ({ page }) => {
		await page.goto('/catalogue', { waitUntil: 'networkidle' });
		await expect(page).toHaveURL(/\/catalogue$/); // no login asked for
		const suites = page.getByTestId('catalogue-suites');
		const example = suites.getByRole('link', { name: 'Example: account information provider' }).first();
		await expect(example).toBeVisible();
		await example.click();
		const test = page.getByTestId('test-DEMO-CONSENT-001');
		await expect(test).toContainText('A consent can be created and read back');
		await expect(test).toContainText('Passes when:');
		await expect(test).toContainText('DEMO 1.1');
		await expect(page.getByText('Responses are checked against this OpenAPI document.')).toBeVisible();
		// Every test of the suite is listed, those a person decides too.
		await expect(page.getByTestId('test-list').locator('> li')).toHaveCount(6);
	});

	test('US-28 an unknown report is not found', async ({ page }) => {
		const response = await page.goto('/reports/CR-2000-AAAAAAAA', { waitUntil: 'networkidle' });
		expect(response?.status()).toBe(404);
		await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
	});

	test('US-28 the signing key is published', async ({ request }) => {
		const response = await request.get('/reports/signing-key');
		expect(response.status()).toBe(200);
		expect(await response.text()).toContain('-----BEGIN PUBLIC KEY-----');
		expect(response.headers()['x-key-id']).toMatch(/^[0-9a-f]{16}$/);
	});

	test('the staff pages ask for a login', async ({ page }) => {
		await page.goto('/staff/participants', { waitUntil: 'networkidle' });
		await expect(page).not.toHaveURL(/\/staff\//);
	});
});
