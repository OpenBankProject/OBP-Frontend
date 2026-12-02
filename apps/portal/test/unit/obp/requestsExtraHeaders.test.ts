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
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('$env/dynamic/public', () => ({ env: { PUBLIC_OBP_BASE_URL: 'https://api.example' } }));

import { obp_requests } from '$lib/obp/requests';

function okResponse(body: unknown) {
	return new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'Content-Type': 'application/json' }
	});
}

describe('obp_requests extra headers', () => {
	afterEach(() => vi.unstubAllGlobals());

	it.each(['post', 'put'] as const)(
		'%s sends the extra headers along with the token',
		async (verb) => {
			const fetchMock = vi.fn().mockResolvedValue(okResponse({ ok: true }));
			vi.stubGlobal('fetch', fetchMock);

			await obp_requests[verb]('/berlin-group/v1.3/consents/c1/authorisations', {}, 'tok', {
				'X-Request-ID': 'a3b1c2d4-0000-4000-8000-000000000000'
			});

			const [url, init] = fetchMock.mock.calls[0];
			expect(url).toBe('https://api.example/berlin-group/v1.3/consents/c1/authorisations');
			expect(init.method).toBe(verb.toUpperCase());
			expect(init.headers).toMatchObject({
				'X-Request-ID': 'a3b1c2d4-0000-4000-8000-000000000000',
				Authorization: 'Bearer tok',
				'Content-Type': 'application/json'
			});
		}
	);

	it('delete sends the extra headers along with the token', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
		vi.stubGlobal('fetch', fetchMock);

		await obp_requests.delete('/berlin-group/v1.3/payments/sepa-credit-transfers/p1', 'tok', {
			'X-Request-ID': 'a3b1c2d4-0000-4000-8000-000000000000'
		});

		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe('https://api.example/berlin-group/v1.3/payments/sepa-credit-transfers/p1');
		expect(init.method).toBe('DELETE');
		expect(init.headers).toMatchObject({
			'X-Request-ID': 'a3b1c2d4-0000-4000-8000-000000000000',
			Authorization: 'Bearer tok',
			'Content-Type': 'application/json'
		});
	});

	it('cannot override the token or the content type through extra headers', async () => {
		const fetchMock = vi.fn().mockResolvedValue(okResponse({}));
		vi.stubGlobal('fetch', fetchMock);

		await obp_requests.post('/x', {}, 'tok', {
			Authorization: 'Bearer other',
			'Content-Type': 'text/plain'
		});

		expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
			Authorization: 'Bearer tok',
			'Content-Type': 'application/json'
		});
	});
});
