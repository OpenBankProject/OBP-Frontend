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

const execSync = vi.hoisted(() => vi.fn());
vi.mock('child_process', () => ({ execSync, default: { execSync } }));

import { getBuildInfo } from '../../../build-info.js';

describe('getBuildInfo', () => {
	beforeEach(() => {
		// without these two, the commit and the branch are asked of git
		vi.stubEnv('GIT_COMMIT', '');
		vi.stubEnv('GIT_BRANCH', '');
		execSync.mockReset();
		execSync.mockReturnValue(Buffer.from('abc1234\n'));
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('runs git by its full location, never by its bare name', () => {
		const info = getBuildInfo('1.2.3');

		expect(execSync).toHaveBeenCalledTimes(2);
		for (const [command] of execSync.mock.calls) {
			expect(command).toMatch(/^\/usr\/bin\/git /);
		}
		expect(info.gitCommit).toBe('abc1234');
		expect(info.gitBranch).toBe('abc1234');
	});

	it('does not run git when the commit and the branch are given', () => {
		vi.stubEnv('GIT_COMMIT', '0123456789abcdef');
		vi.stubEnv('GIT_BRANCH', 'main');

		const info = getBuildInfo('1.2.3');

		expect(execSync).not.toHaveBeenCalled();
		expect(info.gitCommit).toBe('0123456');
		expect(info.gitBranch).toBe('main');
	});
});
