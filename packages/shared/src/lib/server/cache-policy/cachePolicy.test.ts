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
import { describe, it, expect } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { cachePolicy } from './index';

type SessionData = { user?: { username: string } };

/** A request event with only what the hook reads: the session. */
function eventFor(sessionData: SessionData): RequestEvent {
	return { locals: { session: { data: sessionData } } } as unknown as RequestEvent;
}

/** Runs the hook with a page that answers with the given response. */
async function run(sessionData: SessionData, makeResponse: () => Response, duringPage?: (sessionData: SessionData) => void) {
	const event = eventFor(sessionData);
	return cachePolicy({
		event,
		resolve: async () => {
			duringPage?.(sessionData);
			return makeResponse();
		}
	});
}

const signedIn: SessionData = { user: { username: 'alice' } };
const page = () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
const publicFile = () => new Response('{}', { headers: { 'Cache-Control': 'public, max-age=300' } });

function expectNoStore(response: Response) {
	expect(response.headers.get('Cache-Control')).toBe('no-store');
	expect(response.headers.get('Pragma')).toBe('no-cache');
	expect(response.headers.get('Expires')).toBe('0');
}

describe('cachePolicy', () => {
	it('never lets a signed-in user’s page be cached', async () => {
		expectNoStore(await run({ ...signedIn }, page));
	});

	it('overrides a route’s own cache time for a signed-in user', async () => {
		expectNoStore(await run({ ...signedIn }, publicFile));
	});

	it('does not cache an anonymous page that sets no cache time', async () => {
		expectNoStore(await run({}, page));
	});

	it('keeps the cache time a route chose for an anonymous visitor', async () => {
		const response = await run({}, publicFile);
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
		expect(response.headers.get('Pragma')).toBeNull();
	});

	it('treats a user who signs in during the request as signed in', async () => {
		const response = await run({}, publicFile, (sessionData) => {
			sessionData.user = { username: 'alice' };
		});
		expectNoStore(response);
	});

	it('treats a user who signs out during the request as signed in', async () => {
		const response = await run({ ...signedIn }, publicFile, (sessionData) => {
			delete sessionData.user;
		});
		expectNoStore(response);
	});

	it('copies a response whose headers cannot be changed', async () => {
		const frozen = () => {
			const response = new Response('{}');
			Object.defineProperty(response, 'headers', {
				value: new Proxy(response.headers, {
					get(target, property) {
						if (property === 'set') {
							return () => {
								throw new TypeError('immutable');
							};
						}
						const value = Reflect.get(target, property);
						return typeof value === 'function' ? value.bind(target) : value;
					}
				})
			});
			return response;
		};
		const response = await run({ ...signedIn }, frozen);
		expectNoStore(response);
		expect(await response.text()).toBe('{}');
	});
});
