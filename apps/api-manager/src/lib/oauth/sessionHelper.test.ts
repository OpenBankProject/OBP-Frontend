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

// one shared logger, so the test can see which level each message used
const logger = vi.hoisted(() => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn()
}));

vi.mock('@obp/shared/utils', () => ({ createLogger: () => logger }));
vi.mock('./providerFactory', () => ({
	oauth2ProviderFactory: { getClient: vi.fn(() => undefined) }
}));

import { SessionOAuthHelper } from './sessionHelper';
import type { Session } from 'svelte-kit-sessions';

function sessionWith(oauth: unknown): Session {
	return { data: { oauth } } as unknown as Session;
}

describe('SessionOAuthHelper.getSessionOAuth', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('returns null without a warning for a visitor who is not logged in', () => {
		expect(SessionOAuthHelper.getSessionOAuth(sessionWith(undefined))).toBeNull();
		expect(logger.warn).not.toHaveBeenCalled();
	});

	it('warns when the session has a provider but no access token', () => {
		expect(SessionOAuthHelper.getSessionOAuth(sessionWith({ provider: 'keycloak' }))).toBeNull();
		expect(logger.warn).toHaveBeenCalledTimes(1);
	});
});
