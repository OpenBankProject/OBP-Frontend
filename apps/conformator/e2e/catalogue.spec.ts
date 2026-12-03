/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { expect, test } from '@playwright/test';
import { authFile, RUN_TAG } from './support/users';

// The catalogue editor's stories: requirements, a suite built from an OpenAPI document, its tests, approval and a
// new version. Each run makes its own records, named with RUN_TAG.

const requirementRef = `E2E-${RUN_TAG}`;
const suiteCode = `E2E-${RUN_TAG}`;
const suiteName = `E2E suite ${RUN_TAG}`;
let suiteUrl = '';
let automatedTestId = '';

// One automated step against the example OpenAPI document's accounts endpoint
const definition = JSON.stringify({
	steps: [
		{
			kind: 'request',
			name: 'List the accounts',
			method: 'GET',
			path: '/accounts',
			credentials: 'customer',
			expect: [{ status: 200 }, { schema: '#/components/schemas/Accounts' }]
		}
	]
});

test.describe('Catalogue editor', () => {
	test.describe.configure({ mode: 'serial' });
	test.use({ storageState: authFile('staff') });

	test('US-05 record the rules', async ({ page }) => {
		await page.goto('/staff/requirements', { waitUntil: 'networkidle' });
		await page.locator('input[name="reference"]').fill(requirementRef);
		await page.locator('input[name="title"]').fill('Accounts are listed on request');
		await page.locator('textarea[name="wording"]').fill('A provider lists the accounts a consent covers.');
		await page.locator('input[name="source_document"]').fill('E2E framework');
		await page.locator('input[name="source_version"]').fill('1.0');
		await page.getByTestId('requirement-create').click();
		await expect(page.getByText(`Added ${requirementRef}.`)).toBeVisible();
		const row = page.getByTestId('requirements').locator('tr', { hasText: requirementRef });
		await expect(row).toContainText('Accounts are listed on request');
		await expect(row).toContainText('E2E framework');
	});

	test('US-06 build a suite from a standard', async ({ page, baseURL }) => {
		await page.goto('/staff/suites', { waitUntil: 'networkidle' });
		await page.locator('input[name="source"][value="openapi_url"]').check();
		await page.locator('input[name="openapi_url"]').fill(`${baseURL}/catalogue/example-openapi.json`);
		await page.locator('input[name="code"]').fill(suiteCode);
		await page.locator('input[name="name"]').fill(suiteName);
		await page.locator('select[name="system_role"]').selectOption('api_provider');
		await page.locator('select[name="api_family"]').selectOption('account_information');
		await page.getByTestId('suite-create').click();
		await page.waitForURL(/\/staff\/suites\/[^/]+$/);
		suiteUrl = new URL(page.url()).pathname;
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(suiteName);
		await expect(page.getByText('draft', { exact: true }).first()).toBeVisible();
		// The suite names the OpenAPI document its tests check responses against.
		await expect(page.getByRole('link', { name: `${baseURL}/catalogue/example-openapi.json` })).toBeVisible();
		// A suite with no tests cannot be approved yet.
		await expect(page.getByTestId('suite-approve')).toBeDisabled();
		await expect(page.getByText('The suite has no tests.')).toBeVisible();
	});

	test('US-07 write tests without the vendor', async ({ page }) => {
		await page.goto(suiteUrl, { waitUntil: 'networkidle' });
		automatedTestId = await page.locator('input[name="test_id"]').inputValue();
		expect(automatedTestId).toMatch(/^[A-Z0-9]{2,12}(-[A-Z0-9]{1,12}){1,3}$/);
		await page.locator('input[name="title"]').fill('Accounts are listed');
		await page.locator('select[name="kind"]').selectOption('automated');
		await page.locator('select[name="severity"]').selectOption('high');
		await page.getByRole('checkbox', { name: new RegExp(requirementRef) }).check();
		await page.locator('textarea[name="expected_result"]').fill('The accounts come back with status 200.');
		await page.locator('textarea[name="suggested_fix"]').fill('Return the accounts the consent covers.');
		await page.locator('textarea[name="definition"]').fill(definition);
		await page.getByTestId('test-add').click();
		await expect(page.getByText(`Added ${automatedTestId}.`)).toBeVisible();

		const test = page.getByTestId(`test-${automatedTestId}`);
		await expect(test).toContainText('Accounts are listed');
		await expect(test).toContainText('mandatory');
		await expect(test).toContainText('Automated, high severity');
		await expect(test).toContainText(requirementRef);

		// A second test that a person decides. The page has just reloaded, so wait until it is live again.
		await page.waitForLoadState('networkidle');
		const evidenceTestId = await page.locator('input[name="test_id"]').inputValue();
		await page.locator('input[name="title"]').fill('Records of consents are kept');
		await page.locator('select[name="kind"]').selectOption('evidence');
		await page.locator('textarea[name="evidence_required"]').fill('The records policy.');
		await page.getByTestId('test-add').click();
		await expect(page.getByTestId(`test-${evidenceTestId}`)).toContainText('Evidence review');
	});

	test('US-08 freeze what participants are tested against', async ({ page }) => {
		await page.goto(suiteUrl, { waitUntil: 'networkidle' });
		await expect(page.getByTestId('suite-approve')).toBeEnabled();
		await page.getByTestId('suite-approve').click();
		await expect(page.getByText('The suite is now approved.')).toBeVisible();
		// An approved suite offers no add-test form, only a new version.
		await expect(page.getByTestId('test-add')).toHaveCount(0);
		await page.getByTestId('suite-new-version').click();
		await page.waitForURL((url) => url.pathname !== suiteUrl && /\/staff\/suites\/[^/]+$/.test(url.pathname));
		await expect(page.getByText(/version 1\.1\.0/)).toBeVisible();
		await expect(page.getByText('draft', { exact: true }).first()).toBeVisible();
		await expect(page.getByTestId(`test-${automatedTestId}`)).toBeVisible();
	});

	test('US-09 prove a suite before release', async ({ page }) => {
		await page.goto(suiteUrl, { waitUntil: 'networkidle' });
		const reference = page.getByTestId('suite-reference');
		await expect(reference).toBeVisible();
		test.skip(
			(await reference.textContent())?.includes('No participant is marked as the reference') ?? false,
			'No reference participant is registered. Register the OBP sandbox as the reference (apps/conformator/README.md) to run this test.'
		);
		await page.getByTestId('suite-run-reference').click();
		await page.waitForURL(/\/spaces\/[^/]+\/runs\/[^/]+$/);
		await expect(page.getByTestId('run-summary')).toContainText(/passed,/, { timeout: 150_000 });
	});
});
