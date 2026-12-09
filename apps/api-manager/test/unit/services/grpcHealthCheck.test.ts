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

const log = vi.hoisted(() => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn()
}));
// Whether the fake gRPC endpoint is up for the next check.
const endpoint = vi.hoisted(() => ({ up: false }));

vi.mock('$shared/utils/logger', () => ({ createLogger: () => log }));
vi.mock('@grpc/grpc-js', () => ({
	credentials: { createInsecure: () => ({}), createSsl: () => ({}) },
	Client: class {
		waitForReady(_deadline: number, cb: (error?: Error) => void) {
			cb(endpoint.up ? undefined : new Error('Failed to connect before the deadline'));
		}
		close() {}
	}
}));

import { GrpcHealthCheckService } from '$shared/server/health-check/GrpcHealthCheckService';

describe('GrpcHealthCheckService logging', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		endpoint.up = false;
	});

	it('warns once when the endpoint goes down, then logs quietly while it stays down', async () => {
		const check = new GrpcHealthCheckService({ serviceName: 'grpc', host: 'localhost:50051' });

		await check.performCheck();
		await check.performCheck();
		await check.performCheck();

		expect(check.getSnapshot().status).toBe('unhealthy');
		expect(log.warn).toHaveBeenCalledTimes(1);
		expect(log.warn.mock.calls[0]).toHaveLength(1);
		expect(log.warn.mock.calls[0][0]).toContain('Failed to connect before the deadline');
		expect(log.error).not.toHaveBeenCalled();
	});

	it('logs info once when the endpoint recovers, and warns again if it goes down again', async () => {
		const check = new GrpcHealthCheckService({ serviceName: 'grpc', host: 'localhost:50051' });

		await check.performCheck();
		endpoint.up = true;
		await check.performCheck();
		await check.performCheck();
		endpoint.up = false;
		await check.performCheck();

		const recoveries = log.info.mock.calls.filter(([m]) => String(m).includes('succeeded'));
		expect(recoveries).toHaveLength(1);
		expect(log.warn).toHaveBeenCalledTimes(2);
		expect(log.error).not.toHaveBeenCalled();
	});
});
