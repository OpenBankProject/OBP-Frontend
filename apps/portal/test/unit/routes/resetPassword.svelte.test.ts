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
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushSync } from 'svelte';
import { render, screen, fireEvent } from '@testing-library/svelte';

// use:enhance is replaced by one that records the form's submit callback, so a test can start a
// submission without a server.
const submits = vi.hoisted(() => [] as ((input: unknown) => unknown)[]);
vi.mock('$app/forms', () => ({
	enhance: (_form: HTMLFormElement, submit: (input: unknown) => unknown) => {
		submits.push(submit);
		return { destroy: () => {} };
	}
}));

import ResetPasswordPage from '$lib/../routes/reset-password/[token]/+page.svelte';

// No password policy: the page then accepts any password and leaves the check to OBP-API.
const data = { token: 'reset-token', passwordPolicies: null } as never;

async function fillPasswords() {
	const newPassword = document.querySelector('input[name="new_password"]') as HTMLInputElement;
	const confirmPassword = document.querySelector('input[name="confirm_password"]') as HTMLInputElement;
	await fireEvent.input(newPassword, { target: { value: 'NewStr0ng!Pass123' } });
	await fireEvent.input(confirmPassword, { target: { value: 'NewStr0ng!Pass123' } });
}

describe('reset-password page', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
		submits.length = 0;
	});

	it('disables the button while the form is being sent, so a reset link is not used twice', async () => {
		render(ResetPasswordPage, { props: { data, form: null } });
		await fillPasswords();
		expect(screen.getByTestId('submit-reset-password')).toBeEnabled();

		submits[0]({});
		flushSync();

		expect(screen.getByTestId('submit-reset-password')).toBeDisabled();
		expect(screen.getByTestId('submit-reset-password')).toHaveTextContent('Resetting Password');
	});

	it('enables the button again when the reset fails, so the user can read the message and try again', async () => {
		render(ResetPasswordPage, { props: { data, form: null } });
		await fillPasswords();

		const afterSubmit = submits[0]({}) as (result: { update: (options: unknown) => Promise<void> }) => Promise<void>;
		flushSync();
		await afterSubmit({ update: () => Promise.resolve() });
		flushSync();

		expect(screen.getByTestId('submit-reset-password')).toBeEnabled();
	});
});
