/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { createHash, createPublicKey, verify } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { env } from './support/env';
import { bankBaseUrl, bankClientId, bankDiscoveryUrl, makeCredentials, startFakeBank } from './support/fakeBank';
import { isoDateInDays, openAs, RUN_TAG } from './support/users';

// One participant's whole journey, story by story: the regulator registers it and sets up its space, the participant
// adds systems and runs the example suite against the runner's fake bank, submits with evidence, the regulator reviews
// and decides, and a signed report is issued and checked. Each story uses the records the one before it made, so the
// tests run in order and stop at the first failure.

const tag = RUN_TAG.toLowerCase();
const participantName = `E2E Bank ${RUN_TAG}`;
// OBP-API takes bank ids of at most 16 characters.
const spaceId = `cf-${tag}`;
const lifecycleName = `E2E Lifecycle ${RUN_TAG}`;
const EXAMPLE_SUITE = 'Example: account information provider';

// What one story hands to the next
const state = {
	participantUrl: '',
	goodSystemId: '',
	submissionUrl: '',
	reportReference: ''
};
const banks: ChildProcess[] = [];

test.describe.configure({ mode: 'serial' });

test.afterAll(() => {
	for (const bank of banks) bank.kill();
});

/** Adds a system in the participant's space and returns its id. */
async function addSystem(page: Page, name: string, baseUrl: string, discoveryUrl: string): Promise<string> {
	await page.goto(`/spaces/${spaceId}`, { waitUntil: 'networkidle' });
	const form = page.locator('form[action="?/addSystem"]');
	await form.locator('input[name="name"]').fill(name);
	await form.locator('select[name="system_role"]').selectOption('api_provider');
	await form.locator('input[name="base_url"]').fill(baseUrl);
	await form.locator('input[name="discovery_url"]').fill(discoveryUrl);
	await form.locator('input[name="runner_client_id"]').fill(bankClientId);
	await page.getByTestId('system-add').click();
	await expect(page.getByText(`Added ${name}.`)).toBeVisible();
	const href = await page.getByTestId('space-systems').getByRole('link', { name, exact: true }).getAttribute('href');
	const id = href?.split('/').pop();
	if (!id) throw new Error(`The systems table has no link for ${name}.`);
	return id;
}

/** Starts a run of the example suite against one system and waits on the run page until the runner is done with it. */
async function runExampleSuite(page: Page, systemId: string): Promise<void> {
	await page.goto(`/spaces/${spaceId}`, { waitUntil: 'networkidle' });
	await page.locator('select[name="system_id"]').selectOption(systemId);
	const suite = page.locator('select[name="suite_id"] option', { hasText: EXAMPLE_SUITE }).first();
	await expect(suite).toBeAttached();
	await page.locator('select[name="suite_id"]').selectOption((await suite.getAttribute('value')) ?? '');
	await page.getByTestId('run-start').click();
	await page.waitForURL(/\/spaces\/[^/]+\/runs\/[^/]+$/);
	// The runner looks for queued runs every 15 seconds; the page reloads its data every 3 seconds.
	await expect(page.getByText('Waiting for the runner.')).toBeHidden({ timeout: 150_000 });
}

test('example suite is in the catalogue', async ({ browser }) => {
	const { page, context } = await openAs(browser, 'staff');
	await page.goto('/staff/example-data', { waitUntil: 'networkidle' });
	await page.getByTestId('example-add').click();
	await expect(page.getByTestId('example-steps')).toBeVisible({ timeout: 60_000 });
	await expect(page.getByTestId('example-steps')).not.toContainText('Stopped');
	await context.close();
});

test.describe('Participant manager', () => {
	test('US-10 register a participant', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'staff');
		await page.goto('/staff/participants', { waitUntil: 'networkidle' });
		const form = page.locator('form[action="?/register"]');
		await form.locator('input[name="legal_name"]').fill(participantName);
		await form.locator('select[name="category"]').selectOption('bank');
		await form.locator('input[name="space_id"]').fill(spaceId);
		await form.locator('input[name="admin_username"]').fill(env.users.participant.username);
		await page.getByTestId('participant-register').click();
		await page.waitForURL(/\/staff\/participants\/[^/]+$/);
		state.participantUrl = new URL(page.url()).pathname;
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(participantName);

		// The participant gets its own space, kept apart from everyone else's.
		await expect(page.getByTestId('participant-space')).toContainText(spaceId);
		await page.getByTestId('participant-set-up-space').click();
		const steps = page.getByTestId('space-steps');
		await expect(steps).toBeVisible({ timeout: 120_000 });
		await expect(steps).not.toContainText('failed');
		await expect(page.getByTestId('participant-space-exists')).toHaveText('Yes');
		await expect(page.getByRole('link', { name: "Open the participant's space" })).toBeVisible();

		// The regulator's people for this space: the staff user reviews, the approver user approves.
		for (const [username, roleSet] of [
			[env.users.staff.username, 'reviewer'],
			[env.users.approver.username, 'approver']
		]) {
			const add = page.locator('form[action="?/addRegulatorPerson"]');
			await add.locator('input[name="username"]').fill(username);
			await add.locator('select[name="role_set"]').selectOption(roleSet);
			await page.getByTestId('member-add').click();
			await expect(page.getByTestId('member-steps')).not.toContainText('failed');
		}
		await context.close();

		// The participant's admin sees the space; nobody else's.
		const participant = await openAs(browser, 'participant');
		await participant.page.goto('/spaces', { waitUntil: 'networkidle' });
		await expect(participant.page.getByTestId('my-spaces')).toContainText(spaceId);
		await participant.context.close();
	});

	test('US-11 manage the lifecycle', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'staff');
		const decide = async (stage: string, reason: string) => {
			// After the previous decision the page loads again; a form filled before it is live is cleared.
			await page.waitForLoadState('networkidle');
			await page.locator('select[name="stage"]').selectOption(stage);
			await page.locator('textarea[name="reason"]').fill(reason);
			await page.getByTestId('participant-decide').click();
			await expect(page.getByText(`Recorded: ${stage}.`)).toBeVisible();
		};
		const options = () => page.locator('select[name="stage"] option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));

		// The journey's participant moves on to testing.
		await page.goto(state.participantUrl, { waitUntil: 'networkidle' });
		expect(await options()).toEqual(['admitted']);
		await decide('admitted', 'Licensed bank, joins the sandbox.');
		await decide('testing', 'Its space is ready.');
		const lifecycle = page.getByTestId('participant-lifecycle');
		await expect(lifecycle).toContainText('Licensed bank, joins the sandbox.');
		await expect(lifecycle).toContainText('testing');

		// A second participant shows the rules: suspended goes only to remediation or exit, and exited is final.
		await page.goto('/staff/participants', { waitUntil: 'networkidle' });
		const form = page.locator('form[action="?/register"]');
		await form.locator('input[name="legal_name"]').fill(lifecycleName);
		await form.locator('select[name="category"]').selectOption('fintech');
		await form.locator('input[name="space_id"]').fill(`cf-lc-${tag}`);
		await form.locator('input[name="admin_username"]').fill(env.users.participant.username);
		await page.getByTestId('participant-register').click();
		await page.waitForURL(/\/staff\/participants\/[^/]+$/);
		await decide('admitted', 'Applied.');
		expect(await options()).not.toContain('admitted');
		await decide('suspended', 'Did not answer our letters.');
		expect((await options()).sort()).toEqual(['exited', 'remediation']);
		await decide('exited', 'Left the market.');
		expect(await options()).toEqual([]);
		await context.close();
	});

	test('US-12 keep access in line with the participant\'s people', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'staff');
		await page.goto(state.participantUrl, { waitUntil: 'networkidle' });
		await expect(page.getByTestId('organisation-status')).toBeVisible();
		await page.getByTestId('organisation-bring-in-line').click();
		await expect(page.getByTestId('organisation-steps')).not.toContainText('failed');
		await expect(page.getByTestId('organisation-access')).toContainText('Access to the space is in line with the Organisation.');
		// Removing a member, and suspending the Organisation, happen in the API Manager. The test for a leaver losing
		// access needs a second participant user, which these tests do not have yet.
		await context.close();
	});
});

test.describe('Participant admin and developer', () => {
	test('US-14 manage my own people', async ({ browser }) => {
		// A participant admin adds and removes people in the Organisation, in the API Manager, not in Conformator.
		// Here we check what Conformator shows: the admin is a member, and the space follows the Organisation.
		const { page, context } = await openAs(browser, 'staff');
		await page.goto(state.participantUrl, { waitUntil: 'networkidle' });
		await expect(page.getByTestId('organisation-members')).toBeVisible();
		expect(await page.getByTestId('organisation-members').locator('tbody tr').count()).toBeGreaterThan(0);
		await context.close();
	});

	test('US-15 register my system', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'participant');

		// Only a non-production address is accepted.
		await page.goto(`/spaces/${spaceId}`, { waitUntil: 'networkidle' });
		const form = page.locator('form[action="?/addSystem"]');
		await form.locator('input[name="name"]').fill(`Production ${RUN_TAG}`);
		await form.locator('input[name="base_url"]').fill('http://bank.example.com/open-banking/v1');
		await page.getByTestId('system-add').click();
		await expect(page.getByTestId('form-problems')).toBeVisible();

		state.goodSystemId = await addSystem(page, `Sandbox ${RUN_TAG}`, bankBaseUrl(env.goodBankPort), bankDiscoveryUrl(env.goodBankPort));
		await page.goto(`/spaces/${spaceId}/systems/${state.goodSystemId}`, { waitUntil: 'networkidle' });
		// The secrets go to the runner's credentials folder, filed under this id, never into the records.
		await expect(page.getByText("the runner's administrators file this system's secrets under it")).toBeVisible();
		await expect(page.locator('code', { hasText: state.goodSystemId })).toBeVisible();
		await expect(page.locator('body')).not.toContainText('demo-customer-token');
		// What a system is cannot change once it is added.
		await expect(page.locator('form[action="?/save"] select[name="system_role"]')).toHaveCount(0);
		await context.close();
	});

	test('US-16 test my API as often as I like', async ({ browser }) => {
		test.setTimeout(600_000);
		const { page, context } = await openAs(browser, 'participant');

		// A bank that behaves: every automated test passes, each result shows what was expected and what came back.
		makeCredentials(state.goodSystemId);
		banks.push(await startFakeBank(env.goodBankPort));
		await runExampleSuite(page, state.goodSystemId);
		await expect(page.getByTestId('run-summary')).toContainText('1 mandatory test has no pass or fail yet.');
		await expect(page.getByTestId('run-summary')).toContainText('4 passed, 0 failed');
		const consent = page.getByTestId('result-DEMO-CONSENT-001');
		await expect(consent).toContainText('pass');
		await expect(consent).toContainText('Expected:');
		await expect(consent).toContainText('What happened:');
		await expect(consent.getByText('Requests and responses (tokens hidden)')).toBeVisible();
		await expect(page.locator('body')).not.toContainText('demo-customer-token');
		await expect(page.getByTestId('result-DEMO-AUDIT-001')).toContainText('not executed');

		// A bank that gives balances with two decimals: that test fails, with a suggested fix.
		const brokenId = await addSystem(page, `Broken ${RUN_TAG}`, bankBaseUrl(env.brokenBankPort), bankDiscoveryUrl(env.brokenBankPort));
		makeCredentials(brokenId);
		banks.push(await startFakeBank(env.brokenBankPort, 'balance-decimals'));
		await runExampleSuite(page, brokenId);
		await expect(page.getByTestId('run-summary')).toContainText('Failed: DEMO-ACCOUNT-001');
		await expect(page.getByTestId('result-DEMO-ACCOUNT-001')).toContainText('fail');
		await expect(page.getByTestId('result-DEMO-ACCOUNT-001')).toContainText('Suggested fix:');

		// A system the runner has no credentials for: the tests are blocked on the test platform's side, never the
		// participant's.
		const noCredentialsId = await addSystem(page, `No credentials ${RUN_TAG}`, bankBaseUrl(env.goodBankPort), bankDiscoveryUrl(env.goodBankPort));
		await runExampleSuite(page, noCredentialsId);
		await expect(page.getByTestId('run-summary')).toContainText('0 passed, 0 failed, 4 blocked');
		await expect(page.getByTestId('result-DEMO-CONSENT-001')).toContainText("blocked on the test platform's side");
		await expect(page.getByTestId('result-DEMO-CONSENT-001')).toContainText('The runner has neither a client secret nor a certificate for this system.');
		await context.close();
	});

	test('US-21 submit with evidence', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'participant');

		// Submit the good bank's run.
		await page.goto(`/spaces/${spaceId}`, { waitUntil: 'networkidle' });
		const goodRun = page.getByTestId('space-runs').locator('tr', { hasText: `Sandbox ${RUN_TAG}` }).first();
		await goodRun.getByRole('link').click();
		await page.locator('textarea[name="note"]').fill('Our first submission.');
		await page.getByTestId('run-submit').getByRole('button', { name: 'Submit for review' }).click();
		await page.waitForURL(/\/spaces\/[^/]+\/submissions\/[^/]+$/);
		state.submissionUrl = new URL(page.url()).pathname;
		await expect(page.getByTestId('submission-summary')).toContainText('Not ready for approval:');
		await expect(page.getByTestId('submission-summary')).toContainText('DEMO-AUDIT-001 has no pass or fail yet.');

		// Evidence for the test a person must judge, with a file
		const evidence = page.locator('form[action="?/addEvidence"]');
		await evidence.locator('select[name="test_id"]').selectOption('DEMO-AUDIT-001');
		await evidence.locator('textarea[name="note"]').fill('Our records policy keeps every consent change for seven years.');
		await evidence.locator('input[name="file"]').setInputFiles({ name: 'policy.png', mimeType: 'image/png', buffer: onePixelPng() });
		await evidence.getByRole('button', { name: 'Add the evidence' }).click();
		await expect(page.getByText('Evidence added for DEMO-AUDIT-001.')).toBeVisible();

		// A waiver: a date in the past is refused, one in the future is asked.
		const waiver = page.locator('form[action="?/requestWaiver"]');
		await waiver.locator('select[name="test_id"]').selectOption('DEMO-SECURITY-001');
		await waiver.locator('textarea[name="reason"]').fill('Our security officer starts next month.');
		await waiver.locator('input[name="requested_until"]').fill(isoDateInDays(-1));
		await waiver.getByRole('button', { name: 'Ask' }).click();
		await expect(page.getByText('Give a date in the future that the waiver is wanted until.')).toBeVisible();
		await page.goto(state.submissionUrl, { waitUntil: 'networkidle' });
		await waiver.locator('select[name="test_id"]').selectOption('DEMO-SECURITY-001');
		await waiver.locator('textarea[name="reason"]').fill('Our security officer starts next month.');
		await waiver.locator('input[name="requested_until"]').fill(isoDateInDays(60));
		await waiver.getByRole('button', { name: 'Ask' }).click();
		await expect(page.getByText('Waiver asked for DEMO-SECURITY-001.')).toBeVisible();

		// An appeal leaves the record it is about as it was.
		const appeal = page.getByTestId('submission-appeal');
		const about = appeal.locator('select[name="about"] option[value^="conformator_result:"]').first();
		await appeal.locator('select[name="about"]').selectOption((await about.getAttribute('value')) ?? '');
		await appeal.locator('textarea[name="reason"]').fill('The control is in place; the runner cannot see it.');
		await appeal.getByRole('button', { name: 'Appeal' }).click();
		await expect(page.getByText('Appeal made. The original stays as it was until the appeal is decided.')).toBeVisible();
		await context.close();
	});
});

test.describe('Reviewer and approver', () => {
	test('US-23 review a submission', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'staff');
		await page.goto('/reviews', { waitUntil: 'networkidle' });
		await expect(page.getByTestId('reviews')).toContainText(participantName);

		await page.goto(state.submissionUrl, { waitUntil: 'networkidle' });
		await page.getByRole('button', { name: 'Review this submission' }).click();
		await expect(page.getByText('You are now a reviewer of this submission.')).toBeVisible();

		const assess = page.locator('form[action="?/assess"]');
		// An automated result cannot be overridden.
		await assess.locator('select[name="test_id"]').selectOption('DEMO-CONSENT-001');
		await assess.locator('select[name="outcome"]').selectOption('fail');
		await assess.locator('textarea[name="reason"]').fill('Trying to override the runner.');
		await assess.getByRole('button', { name: 'Record the assessment' }).click();
		await expect(page.getByText('DEMO-CONSENT-001 is automated. Its result stands unless an appeal about it is upheld')).toBeVisible();

		// The evidence test is judged by a person.
		await page.goto(state.submissionUrl, { waitUntil: 'networkidle' });
		await assess.locator('select[name="test_id"]').selectOption('DEMO-AUDIT-001');
		await assess.locator('select[name="outcome"]').selectOption('pass');
		await assess.locator('textarea[name="reason"]').fill('The policy covers every consent change.');
		await assess.getByRole('button', { name: 'Record the assessment' }).click();
		await expect(page.getByText('Assessment of DEMO-AUDIT-001 recorded.')).toBeVisible();

		// The waiver is approved; it shows beside the outcome and does not change it.
		const waiver = page.locator('form[action="?/decideWaiver"]').first();
		await waiver.locator('select[name="approved"]').selectOption('yes');
		await waiver.locator('input[name="reason"]').fill('A start date is agreed.');
		await waiver.getByRole('button', { name: 'Decide' }).click();
		await expect(page.getByText(/^Waiver approved until /)).toBeVisible();
		const securityRow = page.getByTestId('submission-tests').locator('tr', { hasText: 'DEMO-SECURITY-001' });
		await expect(securityRow).toContainText('Waived until');
		await expect(securityRow).toContainText('not executed');

		// The appeal is decided.
		const appeal = page.locator('form[action="?/decideAppeal"]').first();
		await appeal.locator('select[name="upheld"]').selectOption('no');
		await appeal.locator('input[name="reason"]').fill('A control is judged by evidence, not by the runner.');
		await appeal.getByRole('button', { name: 'Decide' }).click();
		await expect(page.getByRole('status')).toBeVisible();

		await expect(page.getByTestId('submission-summary')).toContainText('Every mandatory test has passed, is not applicable, or has an approved waiver.');
		await context.close();
	});

	test('US-24 decide, separately', async ({ browser }) => {
		// The reviewer who assessed a test may not decide. Give the reviewer the approver Roles too, so the app has to refuse.
		const staff = await openAs(browser, 'staff');
		await staff.page.goto(state.participantUrl, { waitUntil: 'networkidle' });
		const add = staff.page.locator('form[action="?/addRegulatorPerson"]');
		await add.locator('input[name="username"]').fill(env.users.staff.username);
		await add.locator('select[name="role_set"]').selectOption('approver');
		await staff.page.getByTestId('member-add').click();
		await expect(staff.page.getByTestId('member-steps')).not.toContainText('failed');
		await staff.page.goto(state.submissionUrl, { waitUntil: 'networkidle' });
		await expect(staff.page.getByTestId('submission-decide')).toContainText('You assessed tests of this submission, so another person makes the final decision.');
		await expect(staff.page.getByTestId('submission-decide-button')).toHaveCount(0);
		await staff.context.close();

		// Someone who did not assess can decide, and approval is offered now that nothing blocks it.
		const approver = await openAs(browser, 'approver');
		await approver.page.goto(state.submissionUrl, { waitUntil: 'networkidle' });
		await expect(approver.page.locator('form[action="?/decide"] option[value="yes"]')).toBeEnabled();
		await approver.context.close();
	});

	test('US-25 issue a signed report', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'approver');
		await page.goto(state.submissionUrl, { waitUntil: 'networkidle' });
		await page.locator('form[action="?/decide"] select[name="approved"]').selectOption('yes');
		await page.locator('form[action="?/decide"] input[name="reason"]').fill('Every mandatory test passed or is waived.');
		await page.getByTestId('submission-decide-button').click();
		const done = page.getByText(/^Approved\. Report CR-\d{4}-[A-HJ-NP-Z2-9]{8} is issued\.$/);
		await expect(done).toBeVisible();
		state.reportReference = /CR-\d{4}-[A-HJ-NP-Z2-9]{8}/.exec((await done.textContent()) ?? '')?.[0] ?? '';

		await page.goto(`/reports/${state.reportReference}`, { waitUntil: 'networkidle' });
		await expect(page.getByTestId('report-check')).toContainText('Genuine and valid until');
		await expect(page.locator('body')).toContainText('It is not a licence');
		await expect(page.getByTestId('report-tests')).toContainText('DEMO-AUDIT-001');
		await expect(page.getByText(/signed with key/)).toBeVisible();
		await context.close();
	});
});

test.describe('Anyone', () => {
	test('US-28 check a report', async ({ browser, request }) => {
		// Anyone finds it by its reference, without logging in.
		const { page, context } = await openAs(browser);
		await page.goto('/reports', { waitUntil: 'networkidle' });
		await page.locator('input[name="reference"]').fill(state.reportReference.toLowerCase());
		await page.getByRole('button', { name: 'Check' }).click();
		await expect(page).toHaveURL(new RegExp(`/reports/${state.reportReference}$`));
		await expect(page.getByTestId('report-check')).toContainText('Genuine and valid until');
		await context.close();

		// The downloaded report checks out with the published key alone, without trusting the site.
		const report = await (await request.get(`/reports/${state.reportReference}/report.json`)).json();
		const keyResponse = await request.get('/reports/signing-key');
		const publicKey = createPublicKey(await keyResponse.text());
		const hashOf = (text: string) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
		expect(hashOf(report.content)).toBe(report.report_hash);
		expect(verify(null, Buffer.from(report.report_hash, 'utf8'), publicKey, Buffer.from(report.signature, 'base64'))).toBe(true);
		expect(keyResponse.headers()['x-key-id']).toBe(report.signing_key_id);
		expect(JSON.parse(report.content).reference).toBe(state.reportReference);

		// A forged report is caught: change one word, and the hash no longer matches.
		const forged = report.content.replace('"pass"', '"fail"');
		expect(hashOf(forged)).not.toBe(report.report_hash);
	});

	test('US-25 staff withdraw a report', async ({ browser }) => {
		const { page, context } = await openAs(browser, 'staff');
		await page.goto(`/reports/${state.reportReference}`, { waitUntil: 'networkidle' });
		const withdraw = page.getByTestId('report-withdraw');
		await withdraw.locator('input[name="reason"]').fill('Issued in an end-to-end test.');
		await withdraw.getByRole('button', { name: 'Withdraw' }).click();
		await expect(page.getByText('The report is withdrawn. Anyone checking it now sees that, with your reason.')).toBeVisible();
		await page.goto(`/reports/${state.reportReference}`, { waitUntil: 'networkidle' });
		await expect(page.getByTestId('report-check')).toContainText('Genuine, but withdrawn');
		await expect(page.getByTestId('report-check')).toContainText('Issued in an end-to-end test.');
		await context.close();
	});
});

/** The smallest valid PNG image, as an evidence file */
function onePixelPng(): Buffer {
	return Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
}
