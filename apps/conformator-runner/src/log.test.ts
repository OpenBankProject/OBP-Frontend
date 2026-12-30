/*
 * Copyright (C) 2026 TESOBE GmbH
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
import { afterEach, describe, expect, it, vi } from 'vitest';
import { log } from './log';

describe('log', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it.each([
		['info', 'log', 'INFO'],
		['warn', 'warn', 'WARN'],
		['error', 'error', 'ERROR']
	] as const)('%s writes one line, whatever the message holds', (level, method, label) => {
		const written = vi.spyOn(console, method).mockImplementation(() => {});

		log[level]('one\r\ntwo\nthree\rfour\u001b[31mfive\u2028six');

		expect(written).toHaveBeenCalledTimes(1);
		const text = String(written.mock.calls[0][0]);
		expect(text.slice(text.indexOf(' ') + 1)).toBe(`${label} one\\ntwo\\nthree\\nfour [31mfive six`);
	});

	it('leaves an ordinary message as it is', () => {
		const written = vi.spyOn(console, 'log').mockImplementation(() => {});

		log.info('Run r1 in Zürich-Bank ended: finished.');

		expect(String(written.mock.calls[0][0])).toMatch(/ INFO Run r1 in Zürich-Bank ended: finished\.$/);
	});
});
