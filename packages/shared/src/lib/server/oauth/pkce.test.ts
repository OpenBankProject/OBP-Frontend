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
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { OAuth2ClientWithConfig } from './client';
import { startAuthorization, takeCodeVerifier } from './pkce';

const AUTH_ENDPOINT = 'https://oidc.example.com/obp-oidc/auth';

/** Just enough of SvelteKit's cookies for the helper: a map of name to value. */
function fakeCookies(): Cookies & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		get: (name: string) => values.get(name),
		set: (name: string, value: string) => void values.set(name, value),
		delete: (name: string) => void values.delete(name)
	} as unknown as Cookies & { values: Map<string, string> };
}

function client() {
	return new OAuth2ClientWithConfig('some-app', 'some-secret', 'http://localhost:5174/login/obp/callback');
}

describe('startAuthorization', () => {
	it('keeps the state and a code verifier, and sends only the S256 challenge of the verifier', () => {
		const cookies = fakeCookies();
		const url = startAuthorization(cookies, 'obp_oauth_state', client(), AUTH_ENDPOINT, 'abc:obp-oidc', ['openid']);

		const verifier = cookies.values.get('obp_oauth_state_code_verifier');
		expect(cookies.values.get('obp_oauth_state')).toBe('abc:obp-oidc');
		expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
		expect(url.searchParams.get('state')).toBe('abc:obp-oidc');
		expect(url.searchParams.get('code_challenge_method')).toBe('S256');
		expect(url.searchParams.get('code_challenge')).toBe(createHash('sha256').update(verifier!).digest('base64url'));
		expect(url.toString()).not.toContain(verifier);
	});

	it('makes a new verifier for every login', () => {
		const cookies = fakeCookies();
		startAuthorization(cookies, 'obp_oauth_state', client(), AUTH_ENDPOINT, 's1', ['openid']);
		const first = cookies.values.get('obp_oauth_state_code_verifier');
		startAuthorization(cookies, 'obp_oauth_state', client(), AUTH_ENDPOINT, 's2', ['openid']);
		expect(cookies.values.get('obp_oauth_state_code_verifier')).not.toBe(first);
	});
});

describe('takeCodeVerifier', () => {
	it('gives the verifier once, and keeps the verifiers of apps with different state cookies apart', () => {
		const cookies = fakeCookies();
		startAuthorization(cookies, 'obp_hub_oauth_state', client(), AUTH_ENDPOINT, 's1', ['openid']);
		const verifier = cookies.values.get('obp_hub_oauth_state_code_verifier');

		expect(takeCodeVerifier(cookies, 'obp_oauth_state')).toBeNull();
		expect(takeCodeVerifier(cookies, 'obp_hub_oauth_state')).toBe(verifier);
		expect(takeCodeVerifier(cookies, 'obp_hub_oauth_state')).toBeNull();
	});
});
