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
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The page template that every Portal page is built from.
const html = readFileSync(fileURLToPath(new URL('./app.html', import.meta.url)), 'utf8');

describe('app.html', () => {
	it('gives every page a default title, after the page\'s own title', () => {
		const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
		const title = head.indexOf('<title>OBP Portal</title>');

		expect(title).toBeGreaterThan(-1);
		// The browser uses the first title, so the page's own must come first.
		expect(title).toBeGreaterThan(head.indexOf('%sveltekit.head%'));
	});
});
