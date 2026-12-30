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
import type { Cookies } from '@sveltejs/kit';
import { CodeChallengeMethod, generateCodeVerifier } from 'arctic';
import type { OAuth2ClientWithConfig } from './client';

/** How long a login may take, from leaving for the provider to coming back. */
const LOGIN_COOKIE_MAX_AGE_SECONDS = 60 * 10;

/** The code verifier is kept beside the app's state cookie, so apps on one host (all of localhost) keep theirs apart. */
function codeVerifierCookie(stateCookie: string): string {
	return `${stateCookie}_code_verifier`;
}

/**
 * Starts a login: keeps `state` in the app's state cookie and a new PKCE code verifier beside it, and returns
 * the provider's authorization URL with the verifier's S256 challenge. Only this browser holds the verifier,
 * so a code taken on its way back to the app can't be exchanged by anyone else.
 */
export function startAuthorization(
	cookies: Cookies,
	stateCookie: string,
	client: OAuth2ClientWithConfig,
	authEndpoint: string,
	state: string,
	scopes: string[]
): URL {
	const codeVerifier = generateCodeVerifier();
	const cookieOptions = {
		httpOnly: true,
		maxAge: LOGIN_COOKIE_MAX_AGE_SECONDS,
		secure: import.meta.env.PROD,
		path: '/',
		sameSite: 'lax'
	} as const;
	cookies.set(stateCookie, state, cookieOptions);
	cookies.set(codeVerifierCookie(stateCookie), codeVerifier, cookieOptions);
	return client.createAuthorizationURLWithPKCE(authEndpoint, state, CodeChallengeMethod.S256, codeVerifier, scopes);
}

/** The code verifier startAuthorization kept, once: the cookie is removed as it is read. */
export function takeCodeVerifier(cookies: Cookies, stateCookie: string): string | null {
	const codeVerifier = cookies.get(codeVerifierCookie(stateCookie)) ?? null;
	cookies.delete(codeVerifierCookie(stateCookie), { path: '/' });
	return codeVerifier;
}
