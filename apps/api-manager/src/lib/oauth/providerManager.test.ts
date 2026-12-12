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
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OAuth2ProviderManager } from '@obp/shared/server/oauth';

// A factory that knows one provider and can always set it up.
const factory = {
	getSupportedProviders: () => ['obp-oidc'],
	initializeProvider: async () => ({})
} as never;

describe('OAuth2ProviderManager logging while OBP-API is unreachable', () => {
	let errorSpy: ReturnType<typeof vi.spyOn>;
	let infoSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		infoSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('logs one error for repeated failed attempts, and one line when OBP answers again', async () => {
		let reachable = false;
		const requests = {
			get: async () => {
				if (!reachable) throw new Error('connect ECONNREFUSED');
				return { well_known_uris: [{ provider: 'obp-oidc', url: 'http://oidc/.well-known' }] };
			}
		};
		const manager = new OAuth2ProviderManager(factory, requests);

		await manager.tryInitOauth2Providers();
		await manager.tryInitOauth2Providers();
		await manager.tryInitOauth2Providers();

		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(String(errorSpy.mock.calls[0][1])).toContain('ECONNREFUSED');
		expect(manager.isReady()).toBe(false);

		reachable = true;
		await manager.tryInitOauth2Providers();
		manager.shutdown();

		expect(manager.isReady()).toBe(true);
		expect(errorSpy).toHaveBeenCalledTimes(1);
		const infoLines = infoSpy.mock.calls.map((call) => String(call[1]));
		expect(infoLines.filter((line) => line.includes('again'))).toHaveLength(1);
	});

	it('logs the error again when the failure changes', async () => {
		let message = 'connect ECONNREFUSED';
		const requests = {
			get: async () => {
				throw new Error(message);
			}
		};
		const manager = new OAuth2ProviderManager(factory, requests);

		await manager.tryInitOauth2Providers();
		message = 'timeout';
		await manager.tryInitOauth2Providers();
		await manager.tryInitOauth2Providers();

		expect(errorSpy).toHaveBeenCalledTimes(2);
	});

	it('logs no error again for each attempt when OBP lists no usable provider', async () => {
		const requests = { get: async () => ({ well_known_uris: [] }) };
		const manager = new OAuth2ProviderManager(factory, requests);

		await manager.tryInitOauth2Providers();
		await manager.tryInitOauth2Providers();

		// only the once-per-change summary error
		expect(errorSpy).toHaveBeenCalledTimes(1);
	});
});
