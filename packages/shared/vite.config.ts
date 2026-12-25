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
import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';

// Get version from package.json
const packageJson = JSON.parse(readFileSync('./package.json', 'utf-8'));
const version = packageJson.version;

// Git is run from its fixed place, so no other program named git can run.
const git = '/usr/bin/git';

// Get git commit hash
let gitCommit = 'unknown';
try {
	gitCommit = execSync(`${git} rev-parse --short HEAD`).toString().trim();
} catch (error) {
	console.warn('Could not get git commit hash:', error);
}

// Get git branch
let gitBranch = 'unknown';
try {
	gitBranch = execSync(`${git} rev-parse --abbrev-ref HEAD`).toString().trim();
} catch (error) {
	console.warn('Could not get git branch:', error);
}

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(version),
		__GIT_COMMIT__: JSON.stringify(gitCommit),
		__GIT_BRANCH__: JSON.stringify(gitBranch),
		__BUILD_TIME__: JSON.stringify(new Date().toISOString())
	},
	plugins: [tailwindcss(), sveltekit()],
	test: {
		workspace: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					environment: 'jsdom',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**'],
					setupFiles: ['src/test-setup.ts']
				}
			},
			{
				// Server-only code (src/lib/server) runs in Node, as in the apps.
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/lib/server/**/*.{test,spec}.{js,ts}']
				}
			}
		]
	},
	resolve: {
		conditions: ['browser']
	}
});
