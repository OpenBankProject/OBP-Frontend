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
import { describe, it, expect, vi } from 'vitest';

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));

vi.mock('$shared/utils/logger', () => ({
	createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn, error: vi.fn() })
}));

// Stands in for a browser that cannot download the highlighter
vi.mock('prismjs', () => {
	throw new Error('download failed');
});

import { renderMarkdown } from './helper-funcs';

describe('renderMarkdown when syntax highlighting cannot be loaded', () => {
	it('logs a warning and still renders code blocks', async () => {
		await vi.waitFor(() =>
			expect(warn).toHaveBeenCalledWith(
				expect.stringContaining('could not load syntax highlighting')
			)
		);

		expect(renderMarkdown('```json\n{"a": "<b>"}\n```')).toContain(
			'<code>{&quot;a&quot;: &quot;&lt;b&gt;&quot;}'
		);
	});
});
