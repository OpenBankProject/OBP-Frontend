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
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/server/glossaryCache', () => ({
	explorerResourceDocUrl: (id: string) => `https://explorer/${id}`
}));

import {
	BadFilter,
	canRevokeAt,
	consentFilters,
	consentsListPath,
	hasSystemRole,
	toConsentDetail,
	toConsentRow
} from './consents';

// A consent as OBP-API v7.0.0 returns it, plus a consent id and a JWT, which it never sends,
// to show that the page would not pass them on if it did.
const raw = {
	consent_reference_id: 'ref-1',
	consumer_id: 'consumer-1',
	created_by_user_id: 'user-1',
	status: 'ACCEPTED',
	last_action_date: '2026-12-01T10:00:00Z',
	last_usage_date: null,
	api_standard: 'OBP',
	valid_from: '2025-12-01T10:00:00Z',
	expires: '2025-12-31T10:00:00Z',
	views: [{ bank_id: 'bank-1', account_id: 'acc-1', view_id: 'owner' }],
	entitlements: [{ role_name: 'CanGetAnyUser', bank_id: '' }],
	consent_id: 'consent-id-secret',
	jwt: 'eyJ.secret.jwt'
};

describe('the consent filters', () => {
	it('reads the Consumer, status and offset from the URL into the OBP-API path', () => {
		// Tests that the filters from a link reach GET /management/consents as query parameters.
		const filters = consentFilters(new URL('http://m/consents?consumer_id=consumer-1&status=REVOKED&offset=50'));
		expect(filters).toEqual({ consumerId: 'consumer-1', status: 'REVOKED', offset: 50 });
		expect(consentsListPath(filters)).toBe(
			'/obp/v7.0.0/management/consents?limit=50&offset=50&consumer_id=consumer-1&status=REVOKED'
		);
	});

	it('refuses a status OBP-API does not have, a strange Consumer ID and a bad offset', () => {
		// Tests that bad input is stopped here, so the page can answer 400.
		expect(() => consentFilters(new URL('http://m/consents?status=nonsense'))).toThrow(BadFilter);
		expect(() => consentFilters(new URL('http://m/consents?consumer_id=a%26b'))).toThrow(BadFilter);
		expect(() => consentFilters(new URL('http://m/consents?offset=-1'))).toThrow(BadFilter);
	});
});

describe('the consent shown to the browser', () => {
	it('never passes on a consent id or a JWT', () => {
		// Tests that the credentials stay out of the page even if OBP-API sent them.
		const text = JSON.stringify(toConsentDetail(raw as any));
		expect(text).not.toContain('consent-id-secret');
		expect(text).not.toContain('eyJ.secret.jwt');
	});

	it('names the consent by its consent reference id and shows its bank, dates and accounts', () => {
		// Tests what the detail page shows: who, when and which accounts.
		const detail = toConsentDetail(raw as any);
		expect(detail.consent_reference_id).toBe('ref-1');
		expect(detail.bank_id).toBe('bank-1');
		expect(detail.consumer_id).toBe('consumer-1');
		expect(detail.created_by_user_id).toBe('user-1');
		expect(detail.valid_from).toBe('2025-12-01T10:00:00Z');
		expect(detail.accounts).toEqual([{ bank_id: 'bank-1', account_id: 'acc-1', view_id: 'owner' }]);
		expect(detail.roles).toEqual([{ role_name: 'CanGetAnyUser', bank_id: '' }]);
	});

	it('gives a consent with no account no bank to open it at', () => {
		// Tests that the list shows such a consent without a broken link.
		const row = toConsentRow({ ...raw, views: [] } as any);
		expect(row.bank_id).toBeNull();
	});
});

describe('the roles', () => {
	it('lets only a system-wide role list consents and only the bank role revoke there', () => {
		// Tests the role checks behind the list and the Revoke button.
		const ents = [
			{ role_name: 'CanGetConsentsAtAnyBank', bank_id: '' },
			{ role_name: 'CanRevokeConsentAtBank', bank_id: 'bank-1' }
		];
		expect(hasSystemRole(ents, 'CanGetConsentsAtAnyBank')).toBe(true);
		expect(canRevokeAt(ents, 'bank-1')).toBe(true);
		expect(canRevokeAt(ents, 'bank-2')).toBe(false);
	});
});
