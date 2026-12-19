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

vi.mock('$lib/obp/requests', () => ({
	obp_requests: {
		post: vi.fn(),
		put: vi.fn()
	}
}));

import { obp_requests } from '$lib/obp/requests';
import {
	load,
	actions
} from '$lib/../routes/(protected)/confirm-bg-consent-request-sca/+page.server';

const CONSENT_ID = 'c0ffee00-0000-4000-8000-000000000002';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function session(data: Record<string, unknown>) {
	return { data, setData: vi.fn(async (d) => Object.assign(data, d)), save: vi.fn() };
}

describe('confirm-bg-consent-request-sca Berlin Group calls', () => {
	beforeEach(() => vi.clearAllMocks());

	it('starts the authorisation with a UUID X-Request-ID', async () => {
		vi.mocked(obp_requests.post).mockResolvedValue({
			authorisationId: 'auth-1',
			scaStatus: 'received'
		});

		const result = await load({
			url: new URL(
				`https://portal.example/confirm-bg-consent-request-sca?CONSENT_ID=${CONSENT_ID}`
			),
			locals: { session: session({ oauth: { access_token: 'psu-token' } }) }
		} as never);

		expect(result).toEqual({ consentId: CONSENT_ID, authorisationId: 'auth-1' });
		const [path, body, token, headers] = vi.mocked(obp_requests.post).mock.calls[0];
		expect(path).toBe(`/berlin-group/v1.3/consents/${CONSENT_ID}/authorisations`);
		expect(body).toEqual({ scaAuthenticationData: '' });
		expect(token).toBe('psu-token');
		expect(headers?.['X-Request-ID']).toMatch(UUID);
	});

	// OBP-API answers with the SCA status of the authorisation: `finalised` is a correct code.
	it('answers the challenge with a fresh UUID X-Request-ID', async () => {
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'finalised' });
		const form = new FormData();
		form.append('otp', '123456');
		form.append('consentId', CONSENT_ID);
		form.append('authorisationId', 'auth-1');

		await expect(
			actions.confirm({
				request: { formData: () => Promise.resolve(form) },
				locals: {
					session: session({
						oauth: { access_token: 'psu-token' },
						bgConsentAuthorisation: { consentId: CONSENT_ID, authorisationId: 'auth-1' }
					})
				}
			} as never)
		).rejects.toMatchObject({
			status: 303,
			location: `/confirm-bg-consent-request-redirect-uri?CONSENT_ID=${CONSENT_ID}`
		});

		const [path, body, token, headers] = vi.mocked(obp_requests.put).mock.calls[0];
		expect(path).toBe(`/berlin-group/v1.3/consents/${CONSENT_ID}/authorisations/auth-1`);
		expect(body).toEqual({ scaAuthenticationData: '123456' });
		expect(token).toBe('psu-token');
		expect(headers?.['X-Request-ID']).toMatch(UUID);
	});

	it('stays on the page and keeps the authorisation when the code is not accepted', async () => {
		for (const scaStatus of ['failed', 'received', 'valid']) {
			vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus });
			const form = new FormData();
			form.append('otp', '123456');
			form.append('consentId', CONSENT_ID);
			form.append('authorisationId', 'auth-1');
			const s = session({
				oauth: { access_token: 'psu-token' },
				bgConsentAuthorisation: { consentId: CONSENT_ID, authorisationId: 'auth-1' }
			});

			const result = await actions.confirm({
				request: { formData: () => Promise.resolve(form) },
				locals: { session: s }
			} as never);

			expect(result).toEqual({ message: `Challenge was not accepted. Status: ${scaStatus}` });
			expect(s.data).toHaveProperty('bgConsentAuthorisation');
		}
	});
});
