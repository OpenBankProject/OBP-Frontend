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

vi.mock('$shared/utils/logger', () => ({
	createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })
}));

import { HealthCheckService } from '$shared/health-check/services/HealthCheckService';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('HealthCheckService timeout', () => {
	it('reports a check that takes longer than its timeout as a request timeout', async () => {
		// a service that never answers: fetch fails, like the real one, with the abort reason
		vi.stubGlobal(
			'fetch',
			(_url: string, init: RequestInit) =>
				new Promise((_resolve, reject) => {
					init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
				})
		);

		const service = new HealthCheckService({
			url: 'http://health.invalid/status',
			serviceName: 'Slow service',
			timeout: 10
		});
		await service.performCheck();

		const snapshot = service.getSnapshot();
		expect(snapshot.status).toBe('unhealthy');
		expect(snapshot.error).toBe('Request timeout');
	});
});
