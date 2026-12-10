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
import { describe, expect, it } from 'vitest';
import { colourClasses } from '../branding';
import { LIGHT_CLASS, connectionLight, downComponents, modelInUse, servicesHint, servicesLight, sessionLight } from './statusLights';

describe('status lights', () => {
	it('draws green, amber and red with three different named status dots, so a theme picks their colours', () => {
		const classes = Object.values(LIGHT_CLASS);
		expect(classes).toEqual(['ui-dot-success', 'ui-dot-warning', 'ui-dot-error']);
		expect(new Set(classes).size).toBe(3);
		expect(colourClasses(classes.join(' '))).toEqual([]);
	});

	it('shows a connection green only when healthy', () => {
		expect(connectionLight('healthy')).toBe('green');
		expect(connectionLight('unknown')).toBe('amber');
		expect(connectionLight('degraded')).toBe('red');
		expect(connectionLight('unhealthy')).toBe('red');
	});

	it("shows Opey's services green only when every component is up", () => {
		const up = { up: true };
		expect(servicesLight(null)).toBe('amber');
		expect(servicesLight({ overall: 'ok', components: { obp: up, mcp: up, llm: up } })).toBe('green');
		const degraded = { overall: 'degraded', components: { obp: up, mcp: { up: false }, llm: up } };
		expect(servicesLight(degraded)).toBe('red');
		expect(downComponents(degraded)).toEqual(['mcp']);
		const badKey = { overall: 'degraded', components: { obp: up, llm: { up: false, detail: 'the API key is a placeholder' } } };
		expect(servicesHint(badKey)).toBe('Part of Opey is not working: its AI model (the API key is a placeholder).');
		const badKeyWithModel = { overall: 'degraded', components: { obp: up, llm: { up: false, detail: 'invalid x-api-key', model: 'claude-sonnet-5-5' } } };
		expect(servicesHint(badKeyWithModel)).toBe('Part of Opey is not working: its AI model (invalid x-api-key). Opey uses the AI model claude-sonnet-5-5.');
	});

	it('shows the session green only when it is what the User should have', () => {
		expect(sessionLight({ status: 'loading', isAuthenticated: false, userAuthenticated: true })).toBe('amber');
		expect(sessionLight({ status: 'error', isAuthenticated: false, userAuthenticated: true })).toBe('red');
		expect(sessionLight({ status: 'ready', isAuthenticated: true, userAuthenticated: true })).toBe('green');
		expect(sessionLight({ status: 'ready', isAuthenticated: false, userAuthenticated: true })).toBe('red');
		expect(sessionLight({ status: 'ready', isAuthenticated: false, userAuthenticated: false })).toBe('green');
	});

	it('names the AI model Opey uses, and why when it is not the configured one', () => {
		const up = { up: true };
		const withModel = (llm: Record<string, unknown>) => ({
			overall: 'ok',
			components: { obp: up, redis: up, checkpointer: up, mcp: up, llm: { up: true, ...llm } }
		});
		const usual = withModel({ model: 'claude-sonnet-5-5', configured_model: 'claude-sonnet-5.5', model_fallback: false });
		expect(modelInUse(usual)).toEqual({ model: 'claude-sonnet-5-5', configured: 'claude-sonnet-5.5', fallback: false, detail: null });
		expect(servicesHint(usual)).toContain('Opey uses the AI model claude-sonnet-5-5.');

		const moved = withModel({
			model: 'claude-sonnet-6',
			configured_model: 'claude-sonnet-5.5',
			model_fallback: true,
			model_detail: 'anthropic no longer offers claude-sonnet-5-5'
		});
		expect(modelInUse(moved)?.fallback).toBe(true);
		expect(servicesHint(moved)).toContain(
			'Opey uses the AI model claude-sonnet-6 instead of claude-sonnet-5.5, because anthropic no longer offers claude-sonnet-5-5.'
		);

		// An Opey too old to report its model
		expect(modelInUse(withModel({}))).toBeNull();
		expect(modelInUse(null)).toBeNull();
	});
});
