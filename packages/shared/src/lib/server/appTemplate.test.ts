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
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

const template = readFileSync(new URL('../../app.html', import.meta.url), 'utf-8');

// The title a browser shows when a page adds this to the head.
const titleWith = (head: string) =>
	new JSDOM(template.replace('%sveltekit.head%', head)).window.document.title;

describe('app.html', () => {
	it('gives a page without its own title a default one', () => {
		expect(titleWith('')).not.toBe('');
	});

	it("shows a page's own title instead of the default one", () => {
		expect(titleWith('<title>Banks</title>')).toBe('Banks');
	});
});
