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
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { render, screen } from '@testing-library/svelte';

// use:enhance is replaced by one that records each form's submit callback, so a test can start a
// submission without a server.
const submits = vi.hoisted(() => [] as ((input: unknown) => unknown)[]);
vi.mock('$app/forms', () => ({
	enhance: (_form: HTMLFormElement, submit: (input: unknown) => unknown) => {
		submits.push(submit);
		return { destroy: () => {} };
	}
}));

import PaymentPage from '$lib/../routes/(protected)/confirm-bg-payment/+page.svelte';

const payment = {
	amount: '1',
	currency: 'EUR',
	debtorIban: 'DE10000000000000000001',
	creditorIban: 'DE72370400440532013112',
	creditorName: 'Marcus Delgado',
	remittance: 'Demo',
	status: 'RCVD'
};

// The PageData fields the page reads; cast to satisfy the fuller generated type.
function makeData(overrides = {}) {
	return {
		paymentId: 'pay-1',
		payment,
		state: 'waiting',
		canAct: true,
		authorisationId: '',
		tppRedirectUri: '',
		tppRedirectUriProblem: null,
		...overrides
	} as never;
}

describe('confirm-bg-payment page', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
		submits.length = 0;
	});

	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('offers Continue and Decline while the payment waits for the PSU', () => {
		render(PaymentPage, { props: { data: makeData(), form: null } });

		expect(screen.getByTestId('start-authorisation')).toBeEnabled();
		expect(screen.getByTestId('decline-payment')).toBeEnabled();
	});

	it('asks for the code once the authorisation has started', () => {
		render(PaymentPage, { props: { data: makeData({ authorisationId: 'auth-1' }), form: null } });

		expect(screen.getByTestId('otp-input')).toBeInTheDocument();
		expect(screen.getByTestId('authorise-payment')).toBeInTheDocument();
		expect(screen.getByTestId('resend-code')).toBeInTheDocument();
	});

	it('disables every button while a form is being submitted, so a code is not sent twice', () => {
		render(PaymentPage, { props: { data: makeData({ authorisationId: 'auth-1' }), form: null } });

		expect(submits.length).toBeGreaterThan(0);
		submits[0]({});
		flushSync();

		expect(screen.getByTestId('authorise-payment')).toBeDisabled();
		expect(screen.getByTestId('resend-code')).toBeDisabled();
		expect(screen.getByTestId('decline-payment')).toBeDisabled();
	});

	it('shows where the payment stands, and no actions, once it no longer waits', () => {
		render(PaymentPage, {
			props: {
				data: makeData({
					state: 'executed',
					canAct: false,
					payment: { ...payment, status: 'ACCP' }
				}),
				form: null
			}
		});

		expect(screen.getByTestId('payment-final-state')).toHaveTextContent(/ACCP/);
		expect(screen.queryByTestId('start-authorisation')).toBeNull();
		expect(screen.queryByTestId('decline-payment')).toBeNull();
	});

	it('marks the done, refused, failed and error messages', () => {
		const { unmount } = render(PaymentPage, {
			props: { data: makeData(), form: { message: '', done: true } as never }
		});
		expect(screen.getByTestId('payment-done')).toBeInTheDocument();
		unmount();

		render(PaymentPage, {
			props: { data: makeData(), form: { message: '', refused: true } as never }
		});
		expect(screen.getByTestId('payment-refused')).toHaveTextContent(/Nothing was paid/);
		document.body.innerHTML = '';

		render(PaymentPage, {
			props: { data: makeData(), form: { message: '', failed: true } as never }
		});
		expect(screen.getByTestId('payment-failed')).toBeInTheDocument();
		document.body.innerHTML = '';

		render(PaymentPage, {
			props: { data: makeData(), form: { message: 'OBP-40018: no' } as never }
		});
		expect(screen.getByTestId('payment-error')).toHaveTextContent('OBP-40018');
	});
});
