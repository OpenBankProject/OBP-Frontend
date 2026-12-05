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

/**
 * Which responses browsers and proxies may keep a copy of.
 *
 * - A response to a signed-in user is never cached, whatever the page. It is sent with `Cache-Control: no-store`, even when the route asked for caching, because the page may show that user's own data.
 * - A response to an anonymous visitor is not cached either, unless the route sets its own `Cache-Control` in code. Only content that is the same for everyone and meant to be published should do that, such as a published test suite's OpenAPI file.
 * - Static files (JavaScript, CSS, fonts and images under /_app/immutable) never reach this hook. The production server sends them with a long cache time, because their names change whenever their content does.
 *
 * This is deliberately not a setting. It is a security control, so it behaves the same in every deployment.
 *
 * Responses also get `Pragma: no-cache` and `Expires: 0` with `no-store`. Only very old proxies need them, but security scanners look for them, and OBP-API sends them too.
 */
import type { Handle, RequestEvent } from '@sveltejs/kit';

/** The headers that tell browsers and proxies to keep no copy of a response. */
export const NO_STORE_HEADERS: Readonly<Record<string, string>> = {
	'Cache-Control': 'no-store',
	Pragma: 'no-cache',
	Expires: '0'
};

/** True when the request belongs to a signed-in user: their session has a user in it. */
function isSignedIn(event: RequestEvent): boolean {
	// Every app keeps the user in its svelte-kit-sessions session, but each app declares its own session type.
	const locals = event.locals as { session?: { data?: { user?: unknown } } };
	return Boolean(locals.session?.data?.user);
}

/** Puts the no-store headers on a response, copying it first if its headers cannot be changed. */
function withNoStore(response: Response): Response {
	try {
		for (const [headerName, headerValue] of Object.entries(NO_STORE_HEADERS)) {
			response.headers.set(headerName, headerValue);
		}
		return response;
	} catch {
		// A response passed straight through from fetch() has headers that cannot be changed, so build a copy that can.
		const copy = new Response(response.body, response);
		for (const [headerName, headerValue] of Object.entries(NO_STORE_HEADERS)) {
			copy.headers.set(headerName, headerValue);
		}
		return copy;
	}
}

/**
 * The cache rule as a SvelteKit handle. Put it in each app's `sequence` straight after the session handle, so that it can see who is signed in.
 */
export const cachePolicy: Handle = async ({ event, resolve }) => {
	// Checked before and after the page runs: signing in or out during the request still counts as signed in.
	const signedInBefore = isSignedIn(event);
	const response = await resolve(event);
	const signedIn = signedInBefore || isSignedIn(event);
	// An anonymous response may keep a cache time the route chose on purpose.
	if (!signedIn && response.headers.has('Cache-Control')) {
		return response;
	}
	return withNoStore(response);
};
