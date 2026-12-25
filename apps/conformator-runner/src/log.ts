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

/** One line per event, with the time and a level, on standard output (errors on standard error). */
function line(level: string, message: string): string {
	// Keep each event on one line, whatever text the message holds.
	const oneLine = message.replace(/\r\n|\r|\n/g, '\\n').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
	return `${new Date().toISOString()} ${level} ${oneLine}`;
}

export const log = {
	info: (message: string) => console.log(line('INFO', message)),
	warn: (message: string) => console.warn(line('WARN', message)),
	error: (message: string) => console.error(line('ERROR', message))
};
