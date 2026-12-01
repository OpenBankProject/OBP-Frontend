/*
 * Copyright (C) 2025-2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OBPRequestError } from '@obp/shared/obp';

vi.mock('$lib/obp/requests', () => ({
	obp_requests: {
		get: vi.fn(),
		put: vi.fn()
	}
}));

// Mutable so a test can set DEFAULT_BANK_ID; empty by default, which is how a Portal that never
// configured it runs.
const privateEnv = vi.hoisted(() => ({}) as Record<string, string | undefined>);
vi.mock('$env/dynamic/private', () => ({ env: privateEnv }));

import { obp_requests } from '$lib/obp/requests';
import { actions } from '$lib/../routes/(protected)/confirm-bg-consent-request/+page.server';

const CONSENT_ID = 'c0ffee00-0000-4000-8000-000000000001';
const IBAN_A = 'DE02370400440532013111';
const IBAN_B = 'DE89370400440532013000';
const TPP_URL = 'https://tpp.example.com/callback';

function jwtWith(payload: Record<string, unknown>): string {
	const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
	return `${part({ alg: 'HS256' })}.${part(payload)}.signature`;
}

function consentWith(payload: Record<string, unknown>) {
	return { consent_id: CONSENT_ID, status: 'received', consumer_id: 'tpp', jwt: jwtWith(payload) };
}

const namedConsent = consentWith({
	access: { accounts: [{ iban: IBAN_A }], balances: [{ iban: IBAN_A }] },
	views: [{ bank_id: 'bank-1', account_id: 'acc-a', view_id: 'ReadAccountsBerlinGroup' }],
	request_headers: [{ name: 'TPP-Redirect-URI', values: [TPP_URL] }]
});

const bankOfferedConsent = consentWith({
	access: { accounts: [], balances: [] },
	views: []
});

const myAccounts = {
	accounts: [
		{
			id: 'acc-a',
			bank_id: 'bank-1',
			label: 'Current',
			account_routings: [{ scheme: 'IBAN', address: IBAN_A }]
		},
		{
			id: 'acc-b',
			bank_id: 'bank-1',
			label: 'Savings',
			account_routings: [{ scheme: 'IBAN', address: IBAN_B }]
		}
	]
};

function event(fields: [string, string][], token: string | null = 'psu-token') {
	const form = new FormData();
	for (const [key, value] of fields) form.append(key, value);
	return {
		request: { formData: () => Promise.resolve(form) },
		locals: { session: { data: token ? { oauth: { access_token: token } } : {} } }
	} as never;
}

function routeGets(consent: unknown) {
	vi.mocked(obp_requests.get).mockImplementation(async (path: string) => {
		if (path === `/obp/v5.1.0/user/current/consents/${CONSENT_ID}`) return consent;
		if (path === '/obp/v5.1.0/my/accounts') return myAccounts;
		throw new Error(`unexpected GET ${path}`);
	});
}

describe('confirm-bg-consent-request confirm action', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		delete privateEnv.DEFAULT_BANK_ID;
	});

	it('goes to SCA for a consent that names its accounts, without DEFAULT_BANK_ID and without any management call', async () => {
		routeGets(namedConsent);

		await expect(actions.confirm(event([['consentId', CONSENT_ID]]))).rejects.toMatchObject({
			status: 303,
			location: `/confirm-bg-consent-request-sca?CONSENT_ID=${CONSENT_ID}`
		});
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('ignores a selection posted for a consent that already names its accounts', async () => {
		routeGets(namedConsent);

		await expect(
			actions.confirm(
				event([
					['consentId', CONSENT_ID],
					['selectedIbans', IBAN_B],
					['hasTransactionAccess', 'true']
				])
			)
		).rejects.toMatchObject({ status: 303 });
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('goes to SCA for an allAccounts consent without writing account access', async () => {
		routeGets(consentWith({ access: { availableAccounts: 'allAccounts' }, views: [] }));

		await expect(actions.confirm(event([['consentId', CONSENT_ID]]))).rejects.toMatchObject({
			status: 303,
			location: `/confirm-bg-consent-request-sca?CONSENT_ID=${CONSENT_ID}`
		});
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('records the selection of a bank-offered consent at the bank of the selected accounts', async () => {
		routeGets(bankOfferedConsent);
		vi.mocked(obp_requests.put).mockResolvedValue({});

		await expect(
			actions.confirm(
				event([
					['consentId', CONSENT_ID],
					['selectedIbans', IBAN_B]
				])
			)
		).rejects.toMatchObject({ status: 303 });

		expect(obp_requests.put).toHaveBeenCalledWith(
			`/obp/v5.1.0/management/banks/bank-1/consents/${CONSENT_ID}/account-access`,
			// balances comes from the consent asking for it, not from a posted flag.
			{ access: { accounts: [{ iban: IBAN_B }], balances: [{ iban: IBAN_B }] } },
			'psu-token'
		);
	});

	it('refuses a bank-offered selection that is not one of the PSU accounts', async () => {
		routeGets(bankOfferedConsent);

		const result = await actions.confirm(
			event([
				['consentId', CONSENT_ID],
				['selectedIbans', 'GB33BUKB20201555555555']
			])
		);
		expect(result).toEqual({
			message: 'One of the selected accounts is not one of your accounts.'
		});
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('refuses a bank-offered consent with nothing selected', async () => {
		routeGets(bankOfferedConsent);

		const result = await actions.confirm(event([['consentId', CONSENT_ID]]));
		expect(result).toEqual({ message: 'Please select at least one account to grant access to.' });
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('explains a missing bank role on a bank-offered consent instead of showing the raw error', async () => {
		routeGets(bankOfferedConsent);
		vi.mocked(obp_requests.put).mockRejectedValue(
			new OBPRequestError(
				403,
				'OBP-20006: User is missing one or more roles: CanUpdateConsentAccountAccessAtOneBank or CanUpdateConsentAccountAccessAtAnyBank'
			)
		);

		const result = (await actions.confirm(
			event([
				['consentId', CONSENT_ID],
				['selectedIbans', IBAN_A]
			])
		)) as { message: string };
		expect(result.message).toMatch(/does not let you record that choice yourself/);
	});

	it('reports a consent that cannot be read', async () => {
		vi.mocked(obp_requests.get).mockRejectedValue(
			new OBPRequestError(404, 'OBP-35001: Consent not found.')
		);

		const result = await actions.confirm(event([['consentId', CONSENT_ID]]));
		expect(result).toEqual({ message: 'OBP-35001: Consent not found.' });
	});

	it('refuses without a session token or a consent id', async () => {
		expect(await actions.confirm(event([['consentId', CONSENT_ID]], null))).toEqual({
			message: 'No access token found in session.'
		});
		expect(await actions.confirm(event([]))).toEqual({ message: 'Missing consent id.' });
		expect(obp_requests.get).not.toHaveBeenCalled();
	});
});

describe('confirm-bg-consent-request deny action', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		delete privateEnv.DEFAULT_BANK_ID;
	});

	it('rejects the consent at its own bank and sends the PSU to the TPP', async () => {
		routeGets(namedConsent);
		vi.mocked(obp_requests.put).mockResolvedValue({});

		await expect(actions.deny(event([['consentId', CONSENT_ID]]))).rejects.toMatchObject({
			status: 303,
			location: TPP_URL
		});
		expect(obp_requests.put).toHaveBeenCalledWith(
			`/obp/v5.1.0/banks/bank-1/consents/${CONSENT_ID}`,
			{ status: 'REJECTED' },
			'psu-token'
		);
	});

	it('falls back to DEFAULT_BANK_ID for a consent that names no bank', async () => {
		privateEnv.DEFAULT_BANK_ID = 'default-bank';
		routeGets(bankOfferedConsent);
		vi.mocked(obp_requests.put).mockResolvedValue({});

		const result = await actions.deny(event([['consentId', CONSENT_ID]]));
		expect(result).toEqual({ success: true, message: 'Consent denied.' });
		expect(obp_requests.put).toHaveBeenCalledWith(
			`/obp/v5.1.0/banks/default-bank/consents/${CONSENT_ID}`,
			{ status: 'REJECTED' },
			'psu-token'
		);
	});

	it('refuses when neither the consent nor the configuration names a bank', async () => {
		routeGets(bankOfferedConsent);

		const result = await actions.deny(event([['consentId', CONSENT_ID]]));
		expect(result).toEqual({ message: 'Cannot refuse this consent: it names no bank.' });
		expect(obp_requests.put).not.toHaveBeenCalled();
	});
});
