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
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OBPRequestError } from '$lib/obp/errors';

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
const put = vi.hoisted(() => vi.fn());
const del = vi.hoisted(() => vi.fn());
vi.mock('$lib/obp/requests', () => ({ obp_requests: { get, post, put, delete: del } }));
// The session stands in as { accessToken } so a test can log a User in.
vi.mock('$lib/oauth/sessionHelper', () => ({
	SessionOAuthHelper: { getSessionOAuth: (session: any) => session }
}));
vi.mock('$lib/server/glossaryCache', () => ({
	explorerResourceDocUrl: (id: string) => `https://explorer/${id}`
}));

import { load as listLoad, actions as listActions } from '$lib/../routes/(protected)/regulated-entities/+page.server';
import { load as entityLoad, actions } from '$lib/../routes/(protected)/regulated-entities/[entity_id]/+page.server';

function locals(roles: string[]) {
	const list = roles.map((role_name) => ({ role_name, bank_id: '' }));
	return { session: { data: { user: { user_id: 'u1', entitlements: { list } } }, accessToken: 'token' } };
}

function formRequest(fields: Record<string, string>) {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return { formData: async () => body } as unknown as Request;
}

async function statusOf(promise: Promise<unknown>): Promise<{ status: number; location?: string }> {
	try {
		await promise;
	} catch (e: any) {
		return { status: e.status, location: e.location };
	}
	return { status: 200 };
}

const entity = { entity_id: 'e-1', entity_name: 'Acme Payments', entity_code: 'ACME' };
const params = { entity_id: 'e-1' };

describe('the Regulated Entities list', () => {
	beforeEach(() => {
		get.mockReset();
		post.mockReset();
	});

	it('lists the entities from GET /obp/v5.1.0/regulated-entities', async () => {
		// Tests the call and that the create form follows CanCreateRegulatedEntity.
		get.mockResolvedValue({ entities: [entity] });
		const data: any = await listLoad({ locals: locals(['CanCreateRegulatedEntity']) } as any);
		expect(get.mock.calls[0][0]).toBe('/obp/v5.1.0/regulated-entities');
		expect(data.entities[0].entity_id).toBe('e-1');
		expect(data.canCreate).toBe(true);
	});

	it('shows OBP-API message when the list fails, and no create form without the role', async () => {
		// Tests that the endpoint's own error reaches the page.
		get.mockRejectedValue(new OBPRequestError('OBP-50000', 'OBP-50000: Unknown Error.', 500));
		const data: any = await listLoad({ locals: locals([]) } as any);
		expect(data.loadError).toBe('OBP-50000: Unknown Error.');
		expect(data.canCreate).toBe(false);
	});

	it('creates an entity with POST and opens it', async () => {
		// Tests the body sent to OBP-API and the redirect to the new entity.
		post.mockResolvedValue({ ...entity, entity_id: 'new-1' });
		const result = await statusOf(
			listActions.create({
				locals: locals(['CanCreateRegulatedEntity']),
				request: formRequest({ entity_name: 'Acme Payments', entity_code: 'ACME', services: '["PSP_AI"]' })
			} as any) as Promise<unknown>
		);
		expect(post.mock.calls[0][0]).toBe('/obp/v5.1.0/regulated-entities');
		expect(post.mock.calls[0][1]).toMatchObject({ entity_name: 'Acme Payments', entity_code: 'ACME', services: ['PSP_AI'] });
		expect(result).toEqual({ status: 303, location: '/regulated-entities/new-1' });
	});

	it('refuses to create with 403 without the role and 400 without a name', async () => {
		// Tests both checks happen before any call to OBP-API.
		const refused: any = await listActions.create({ locals: locals([]), request: formRequest({ entity_name: 'A', entity_code: 'A' }) } as any);
		expect(refused.status).toBe(403);
		const bad: any = await listActions.create({ locals: locals(['CanCreateRegulatedEntity']), request: formRequest({ entity_code: 'A' }) } as any);
		expect(bad.status).toBe(400);
		expect(post).not.toHaveBeenCalled();
	});

	it('passes on OBP-API status and message when the create fails', async () => {
		// Tests that a refused create shows the endpoint's error message.
		post.mockRejectedValue(new OBPRequestError('OBP-34103', 'OBP-34103: Regulated entity code already exists.', 400));
		const result: any = await listActions.create({
			locals: locals(['CanCreateRegulatedEntity']),
			request: formRequest({ entity_name: 'A', entity_code: 'A' })
		} as any);
		expect(result.status).toBe(400);
		expect(result.data.error).toBe('OBP-34103: Regulated entity code already exists.');
	});
});

describe('one regulated entity', () => {
	beforeEach(() => {
		get.mockReset();
		post.mockReset();
		put.mockReset();
		del.mockReset();
	});

	it('reads the entity and its attributes for a user with the attributes role', async () => {
		// Tests both paths and the permissions passed to the page.
		get.mockImplementation(async (path: string) =>
			path.endsWith('/attributes')
				? { attributes: [{ regulated_entity_attribute_id: 'a-1', regulated_entity_id: 'e-1', name: 'ENTITY_STATUS', attribute_type: 'STRING', value: 'active' }] }
				: entity
		);
		const data: any = await entityLoad({ locals: locals(['CanGetRegulatedEntityAttributes', 'CanDeleteRegulatedEntity']), params } as any);
		expect(get.mock.calls.map((c) => c[0])).toEqual(['/obp/v5.1.0/regulated-entities/e-1', '/obp/v5.1.0/regulated-entities/e-1/attributes']);
		expect(data.attributes[0].value).toBe('active');
		expect(data.permissions).toMatchObject({ canDelete: true, canCreateAttribute: false });
		expect(data.statuses).toEqual(['applicant', 'active', 'suspended', 'revoked']);
	});

	it('does not ask for the attributes without the role', async () => {
		// Tests that the page shows the role alert instead of a refused call.
		get.mockResolvedValue(entity);
		const data: any = await entityLoad({ locals: locals([]), params } as any);
		expect(get).toHaveBeenCalledTimes(1);
		expect(data.attributes).toEqual([]);
	});

	it('answers 404 when OBP-API has no such entity', async () => {
		// Tests that OBP-API's 404 reaches the reader as a 404.
		get.mockRejectedValue(new OBPRequestError('OBP-34102', 'OBP-34102: Regulated Entity not found.', 404));
		const result = await statusOf(entityLoad({ locals: locals([]), params: { entity_id: 'nope' } } as any) as Promise<unknown>);
		expect(result.status).toBe(404);
	});

	it('adds an ENTITY_STATUS attribute with one of the four statuses', async () => {
		// Tests the POST path and body.
		post.mockResolvedValue({});
		const result: any = await actions.addAttribute({
			locals: locals(['CanCreateRegulatedEntityAttribute']),
			params,
			request: formRequest({ name: 'ENTITY_STATUS', value: 'suspended', attribute_type: 'STRING' })
		} as any);
		expect(post.mock.calls[0][0]).toBe('/obp/v5.1.0/regulated-entities/e-1/attributes');
		expect(post.mock.calls[0][1]).toEqual({ name: 'ENTITY_STATUS', attribute_type: 'STRING', value: 'suspended', is_active: true });
		expect(result.message).toMatch(/added/);
	});

	it('refuses an ENTITY_STATUS that is not one of the four with 400', async () => {
		// Tests that OBP-API never gets a status it would not understand.
		const result: any = await actions.addAttribute({
			locals: locals(['CanCreateRegulatedEntityAttribute']),
			params,
			request: formRequest({ name: 'ENTITY_STATUS', value: 'closed', attribute_type: 'STRING' })
		} as any);
		expect(result.status).toBe(400);
		expect(post).not.toHaveBeenCalled();
	});

	it('changes an attribute with PUT and deletes one with DELETE', async () => {
		// Tests the paths of one attribute.
		put.mockResolvedValue({});
		del.mockResolvedValue({});
		await actions.updateAttribute({
			locals: locals(['CanUpdateRegulatedEntityAttribute']),
			params,
			request: formRequest({ attribute_id: 'a-1', name: 'CERTIFICATE_SERIAL_NUMBER', value: '0A1B', attribute_type: 'STRING', is_active: 'false' })
		} as any);
		expect(put.mock.calls[0][0]).toBe('/obp/v5.1.0/regulated-entities/e-1/attributes/a-1');
		expect(put.mock.calls[0][1]).toMatchObject({ value: '0A1B', is_active: false });
		await actions.deleteAttribute({ locals: locals(['CanDeleteRegulatedEntityAttribute']), params, request: formRequest({ attribute_id: 'a-1' }) } as any);
		expect(del.mock.calls[0][0]).toBe('/obp/v5.1.0/regulated-entities/e-1/attributes/a-1');
	});

	it('refuses each change with 403 for a user without its role', async () => {
		// Tests that the role checks happen here, before any call to OBP-API.
		const request = formRequest({ attribute_id: 'a-1', name: 'X', value: 'y', attribute_type: 'STRING' });
		const results: any[] = await Promise.all([
			actions.remove({ locals: locals([]), params } as any),
			actions.addAttribute({ locals: locals([]), params, request } as any),
			actions.updateAttribute({ locals: locals([]), params, request } as any),
			actions.deleteAttribute({ locals: locals([]), params, request } as any)
		]);
		expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403]);
		expect(post).not.toHaveBeenCalled();
		expect(put).not.toHaveBeenCalled();
		expect(del).not.toHaveBeenCalled();
	});

	it('deletes the entity and goes back to the register', async () => {
		// Tests the DELETE path and the redirect.
		del.mockResolvedValue({});
		const result = await statusOf(actions.remove({ locals: locals(['CanDeleteRegulatedEntity']), params } as any) as Promise<unknown>);
		expect(del.mock.calls[0][0]).toBe('/obp/v5.1.0/regulated-entities/e-1');
		expect(result).toEqual({ status: 303, location: '/regulated-entities' });
	});
});
