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
import { env } from '$env/dynamic/public';
import { createLogger } from '@obp/shared/utils';

const logger = createLogger('HubApps');

/** One application of this installation, as OBP-API's Apps page lists it, and whether it answered just now. */
export interface InstalledApp {
	name: string;
	/** The app directory entry, such as public_obp_portal_url. */
	key: string;
	url: string;
	/** Whether its status or health page answered: true, false, or null when it has no such page. */
	working: boolean | null;
}

/** The parts of an app that are not pages for people, so the catalogue leaves them out. */
const NOT_FOR_PEOPLE = new Set(['public_obp_mcp_internal_url', 'public_rabbit_cats_adapter_url', 'public_obp_hub_url']);

const PROBE_TIMEOUT_MS = 3_000;
const CACHE_MS = 60 * 1000;
let cached: { at: number; apps: InstalledApp[] } | null = null;

async function answers(url: string): Promise<boolean> {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
		return response.ok;
	} catch {
		return false;
	}
}

/**
 * The applications of this installation, from OBP-API's Apps page (GET /apps as JSON), each checked through
 * its status or health page. Cached for a minute. Null when OBP-API could not be read, so the page can say so.
 */
export async function installedApps(): Promise<InstalledApp[] | null> {
	if (cached && Date.now() - cached.at < CACHE_MS) return cached.apps;
	const base = (env.PUBLIC_OBP_BASE_URL ?? '').replace(/\/+$/, '');
	let entries: Array<Record<string, string>>;
	try {
		const response = await fetch(`${base}/apps`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
		if (!response.ok) throw new Error(`OBP-API answered ${response.status}`);
		entries = (await response.json())?.app_directory ?? [];
	} catch (err) {
		logger.warn('Could not read the Apps page of OBP-API:', err);
		return cached?.apps ?? null;
	}
	const apps = await Promise.all(
		entries
			.filter((entry) => entry.url && !NOT_FOR_PEOPLE.has(entry.key))
			.map(async (entry): Promise<InstalledApp> => {
				const probe = entry.status_url || entry.health_url;
				return { name: entry.name, key: entry.key, url: entry.url, working: probe ? await answers(probe) : null };
			})
	);
	apps.sort((a, b) => a.name.localeCompare(b.name));
	cached = { at: Date.now(), apps };
	return apps;
}

/** The API Manager's address, from the Apps page, for the menu and for requests for Roles. */
export function apiManagerUrlIn(apps: InstalledApp[] | null): string | null {
	const url = apps?.find((app) => app.key === 'public_obp_api_manager_url')?.url ?? '';
	return url ? url.replace(/\/+$/, '') : null;
}
