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

const warn = vi.hoisted(() => vi.fn());
vi.mock('@obp/shared/utils', () => ({
	createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn, error: vi.fn() })
}));

import { validExternalLinks } from './externalLinks';

describe('validExternalLinks', () => {
	it('keeps set links and warns once, by the real variable name, for a missing one', () => {
		const links = {
			PORTAL_URL: { variable: 'PUBLIC_PORTAL_URL', url: 'https://portal.example' },
			SUBSCRIPTIONS_URL: { variable: 'PUBLIC_SUBSCRIPTIONS_URL', url: undefined }
		};

		expect(validExternalLinks(links)).toEqual({ PORTAL_URL: 'https://portal.example' });
		expect(validExternalLinks(links)).toEqual({ PORTAL_URL: 'https://portal.example' });

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith(
			'Environment variable PUBLIC_SUBSCRIPTIONS_URL is not set, it will not show up in the menu.'
		);
	});
});
