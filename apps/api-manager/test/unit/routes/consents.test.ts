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
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OBPRequestError } from '$lib/obp/errors';

const get = vi.hoisted(() => vi.fn());
const del = vi.hoisted(() => vi.fn());
vi.mock('$lib/obp/requests', () => ({ obp_requests: { get, delete: del } }));
// The session stands in as { accessToken } so a test can log a User in.
vi.mock('$lib/oauth/sessionHelper', () => ({
	SessionOAuthHelper: { getSessionOAuth: (session: any) => session }
}));
vi.mock('$lib/server/glossaryCache', () => ({
	explorerResourceDocUrl: (id: string) => `https://explorer/${id}`
}));
// The real toConsentRow, wrapped so a test can see what it is called with.
vi.mock('$lib/server/consents', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/server/consents')>();
	return { ...actual, toConsentRow: vi.fn(actual.toConsentRow) };
});

import { toConsentRow } from '$lib/server/consents';
import { load as listLoad } from '$lib/../routes/(protected)/consents/+page.server';
import { load as detailLoad, actions } from '$lib/../routes/(protected)/consents/[bank_id]/[consent_reference_id]/+page.server';

function locals(roles: { role_name: string; bank_id: string }[]) {
	return { session: { data: { user: { user_id: 'u1', entitlements: { list: roles } } }, accessToken: 'token' } };
}

// A consent and, which OBP-API v7.0.0 never sends, a consent id and a JWT.
const consent = {
	consent_reference_id: 'ref-1',
	consumer_id: 'consumer-1',
	created_by_user_id: 'user-1',
	status: 'ACCEPTED',
	views: [{ bank_id: 'bank-1', account_id: 'acc-1', view_id: 'owner' }],
	consent_id: 'consent-id-secret',
	jwt: 'eyJ.secret.jwt'
};

async function statusOf(promise: Promise<unknown>): Promise<number> {
	try {
		await promise;
	} catch (e: any) {
		return e.status;
	}
	return 200;
}

describe('the Consents list', () => {
	beforeEach(() => get.mockReset());

	it('lists every participant consent from GET /management/consents with the filters', async () => {
		// Tests the call to OBP-API and that a consent id or a JWT would not reach the browser.
		get.mockResolvedValue({ consents: [consent] });
		const data: any = await listLoad({
			locals: locals([{ role_name: 'CanGetConsentsAtAnyBank', bank_id: '' }]),
			url: new URL('http://m/consents?consumer_id=consumer-1&status=ACCEPTED')
		} as any);
		expect(get.mock.calls[0][0]).toBe('/obp/v7.0.0/management/consents?limit=50&offset=0&consumer_id=consumer-1&status=ACCEPTED');
		expect(data.consents[0].consent_reference_id).toBe('ref-1');
		expect(JSON.stringify(data)).not.toMatch(/consent-id-secret|eyJ\.secret\.jwt/);
	});

	it('gives toConsentRow each consent by itself, without its position or the list', async () => {
		// Tests that a second parameter added to toConsentRow later would not be filled by .map.
		vi.mocked(toConsentRow).mockClear();
		get.mockResolvedValue({ consents: [consent, { ...consent, consent_reference_id: 'ref-2' }] });
		const data: any = await listLoad({
			locals: locals([{ role_name: 'CanGetConsentsAtAnyBank', bank_id: '' }]),
			url: new URL('http://m/consents')
		} as any);
		expect(data.consents).toHaveLength(2);
		for (const call of vi.mocked(toConsentRow).mock.calls) expect(call).toHaveLength(1);
	});

	it('shows the role alert without calling OBP-API for a user without the role', async () => {
		// Tests that a user without CanGetConsentsAtAnyBank gets no data and no call is made.
		const data: any = await listLoad({ locals: locals([]), url: new URL('http://m/consents') } as any);
		expect(data.hasRole).toBe(false);
		expect(get).not.toHaveBeenCalled();
	});

	it('answers 400 to a status OBP-API does not have', async () => {
		// Tests that bad input in the URL gets a plain 400, not a call to OBP-API.
		const status = await statusOf(
			listLoad({ locals: locals([{ role_name: 'CanGetConsentsAtAnyBank', bank_id: '' }]), url: new URL('http://m/consents?status=nope') } as any) as Promise<unknown>
		);
		expect(status).toBe(400);
		expect(get).not.toHaveBeenCalled();
	});
});

describe('one consent', () => {
	beforeEach(() => {
		get.mockReset();
		del.mockReset();
	});

	it('reads it from GET /management/banks/BANK_ID/consents/CONSENT_REFERENCE_ID', async () => {
		// Tests the path and that the revoke button follows the role at that bank.
		get.mockResolvedValue(consent);
		const data: any = await detailLoad({
			locals: locals([{ role_name: 'CanRevokeConsentAtBank', bank_id: 'bank-1' }]),
			params: { bank_id: 'bank-1', consent_reference_id: 'ref-1' }
		} as any);
		expect(get.mock.calls[0][0]).toBe('/obp/v7.0.0/management/banks/bank-1/consents/ref-1');
		expect(data.consent.accounts).toHaveLength(1);
		expect(data.canRevoke).toBe(true);
	});

	it('answers 404 when OBP-API has no such consent', async () => {
		// Tests that OBP-API's 404 reaches the reader as a 404 with its message.
		get.mockRejectedValue(new OBPRequestError('OBP-35003', 'OBP-35003: Consent not found.', 404));
		const status = await statusOf(
			detailLoad({ locals: locals([]), params: { bank_id: 'bank-1', consent_reference_id: 'nope' } } as any) as Promise<unknown>
		);
		expect(status).toBe(404);
	});

	it('revokes it with DELETE /management/banks/BANK_ID/consents/CONSENT_REFERENCE_ID for a user with the role', async () => {
		// Tests the revoke call OBP-API answers.
		del.mockResolvedValue({});
		const result: any = await actions.revoke({
			locals: locals([{ role_name: 'CanRevokeConsentAtBank', bank_id: 'bank-1' }]),
			params: { bank_id: 'bank-1', consent_reference_id: 'ref-1' }
		} as any);
		expect(del.mock.calls[0][0]).toBe('/obp/v7.0.0/management/banks/bank-1/consents/ref-1');
		expect(result.message).toMatch(/revoked/);
	});

	it('refuses to revoke with 403 for a user without the role at that bank', async () => {
		// Tests that the role check happens here, before any call to OBP-API.
		const result: any = await actions.revoke({
			locals: locals([{ role_name: 'CanRevokeConsentAtBank', bank_id: 'bank-2' }]),
			params: { bank_id: 'bank-1', consent_reference_id: 'ref-1' }
		} as any);
		expect(result.status).toBe(403);
		expect(del).not.toHaveBeenCalled();
	});
});
