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

vi.mock('$lib/obp/requests', () => ({
	obp_requests: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }
}));

import { obp_requests } from '$lib/obp/requests';
import { OBPRequestError } from '@obp/shared/obp';
import { load, actions } from './+page.server.js';

const PAYMENT_PATH = '/berlin-group/v1.3/payments/sepa-credit-transfers/pay-1';

// The payment as OBP-API shows it to the SCA front end: the TPP's request body, its status and the
// TPP's redirect addresses.
const lodgedPayment = {
	instructedAmount: { currency: 'EUR', amount: '1' },
	debtorAccount: { iban: 'DE10000000000000000001' },
	creditorAccount: { iban: 'DE72370400440532013112' },
	creditorName: 'Marcus Delgado',
	remittanceInformationUnstructured: 'Demo',
	transactionStatus: 'RCVD',
	_links: {
		tppRedirect: { href: 'https://hola.example/bg-payment-return' },
		tppNokRedirect: { href: 'https://hola.example/bg-payment-refused' }
	}
};

/** A session like svelte-kit-sessions gives the page: data plus setData and save. */
function session(data: Record<string, unknown> = { oauth: { access_token: 'psu-token' } }) {
	const s = {
		data,
		setData: vi.fn(async (next: Record<string, unknown>) => {
			s.data = next;
		}),
		save: vi.fn(async () => {})
	};
	return s;
}

function event(opts: { query?: string; form?: Record<string, string>; s?: ReturnType<typeof session> }) {
	const s = opts.s ?? session();
	const formData = new FormData();
	Object.entries(opts.form ?? {}).forEach(([k, v]) => formData.append(k, v));
	return {
		url: new URL(`https://portal.example/confirm-bg-payment${opts.query ?? '?paymentId=pay-1'}`),
		request: { formData: async () => formData },
		locals: { session: s }
	} as never;
}

describe('confirm-bg-payment load', () => {
	beforeEach(() => vi.clearAllMocks());

	it('shows the payment read with the PSU token and does not start an authorisation', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		const data: any = await load(event({}));
		expect(obp_requests.get).toHaveBeenCalledWith(PAYMENT_PATH, 'psu-token', expect.objectContaining({ 'X-Request-ID': expect.any(String) }));
		expect(obp_requests.post).not.toHaveBeenCalled();
		expect(data.payment).toMatchObject({ amount: '1', currency: 'EUR', creditorIban: 'DE72370400440532013112', creditorName: 'Marcus Delgado', debtorIban: 'DE10000000000000000001', status: 'RCVD' });
		expect(data.authorisationId).toBe('');
		expect(data.tppRedirectUriProblem).toBeNull();
	});

	it('asks for the code when this payment already has an authorisation', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const data: any = await load(event({ s }));
		expect(data.authorisationId).toBe('auth-1');
	});

	it('ignores an authorisation remembered for another payment', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'other', authorisationId: 'auth-9' } });
		const data: any = await load(event({ s }));
		expect(data.authorisationId).toBe('');
	});

	it('reports a missing paymentId', async () => {
		const data: any = await load(event({ query: '' }));
		expect(data.loadError).toMatch(/paymentId/);
		expect(obp_requests.get).not.toHaveBeenCalled();
	});

	it('reports what OBP-API answered when the payment cannot be read', async () => {
		vi.mocked(obp_requests.get).mockRejectedValue(new OBPRequestError(403, 'OBP-40062: not yours'));
		const data: any = await load(event({}));
		expect(data.loadError).toContain('OBP-40062');
	});

	it('does not offer a TPP address that breaks the redirect rules', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, _links: { tppRedirect: { href: 'http://evil.example/x' } } });
		const data: any = await load(event({}));
		expect(data.tppRedirectUriProblem).toMatch(/http is only allowed/);
	});

	it('offers the actions only while the payment waits for the PSU', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		expect(((await load(event({}))) as any).canAct).toBe(true);
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, transactionStatus: 'ACCP' });
		expect(((await load(event({}))) as any).canAct).toBe(false);
	});

	it('encodes the payment id in the path', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		await load(event({ query: '?paymentId=a%2Fb' }));
		expect(vi.mocked(obp_requests.get).mock.calls[0][0]).toBe('/berlin-group/v1.3/payments/sepa-credit-transfers/a%2Fb');
	});
});

describe('confirm-bg-payment actions', () => {
	beforeEach(() => vi.clearAllMocks());

	it('start creates the authorisation once and remembers it in the session', async () => {
		vi.mocked(obp_requests.post).mockResolvedValue({ scaStatus: 'received', authorisationId: 'auth-1' });
		const s = session();
		await actions.start(event({ form: { paymentId: 'pay-1' }, s }));
		expect(obp_requests.post).toHaveBeenCalledWith(`${PAYMENT_PATH}/authorisations`, {}, 'psu-token', expect.objectContaining({ 'X-Request-ID': expect.any(String) }));
		expect(s.data.bgPaymentAuthorisation).toEqual({ paymentId: 'pay-1', authorisationId: 'auth-1' });
		expect(s.save).toHaveBeenCalled();
	});

	it('start shows why OBP-API refused, such as a PSU who may not pay from the account', async () => {
		vi.mocked(obp_requests.post).mockRejectedValue(new OBPRequestError(403, 'OBP-30019: no view'));
		const result: any = await actions.start(event({ form: { paymentId: 'pay-1' } }));
		expect(result.message).toContain('OBP-30019');
	});

	it('confirm sends the code and returns the PSU to the TPP', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'finalised' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		await expect(actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' }, s }))).rejects.toMatchObject({
			status: 303,
			location: 'https://hola.example/bg-payment-return'
		});
		expect(obp_requests.put).toHaveBeenCalledWith(`${PAYMENT_PATH}/authorisations/auth-1`, { scaAuthenticationData: '123' }, 'psu-token', expect.any(Object));
		expect(s.data.bgPaymentAuthorisation).toBeUndefined();
	});

	it('confirm uses the authorisation from the session, not one posted by the browser', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'finalised' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		await expect(actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123', authorisationId: 'forged' }, s }))).rejects.toMatchObject({ status: 303 });
		expect(vi.mocked(obp_requests.put).mock.calls[0][0]).toBe(`${PAYMENT_PATH}/authorisations/auth-1`);
	});

	it('confirm without a started authorisation asks the PSU to start one', async () => {
		const result: any = await actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' } }));
		expect(result.message).toMatch(/start/i);
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('a wrong code keeps the authorisation so the PSU can retry with the same code they hold', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.put).mockRejectedValue(new OBPRequestError(400, 'OBP-40012: wrong answer'));
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const result: any = await actions.confirm(event({ form: { paymentId: 'pay-1', otp: '999' }, s }));
		expect(result.message).toContain('OBP-40012');
		expect(s.data.bgPaymentAuthorisation).toEqual({ paymentId: 'pay-1', authorisationId: 'auth-1' });
	});

	it('confirm stays on the page with a success message when the TPP left no usable address', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, _links: {} });
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'finalised' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const result: any = await actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' }, s }));
		expect(result.done).toBe(true);
	});

	it('refuse cancels the payment at OBP-API, then sends the PSU to the TPP-Nok-Redirect-URI', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.delete).mockResolvedValue(null);
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		await expect(actions.refuse(event({ form: { paymentId: 'pay-1' }, s }))).rejects.toMatchObject({
			status: 303,
			location: 'https://hola.example/bg-payment-refused'
		});
		expect(obp_requests.delete).toHaveBeenCalledWith(PAYMENT_PATH, 'psu-token', expect.objectContaining({ 'X-Request-ID': expect.any(String) }));
		expect(obp_requests.post).not.toHaveBeenCalled();
		expect(obp_requests.put).not.toHaveBeenCalled();
		expect(s.data.bgPaymentAuthorisation).toBeUndefined();
	});

	it('refuse falls back to the TPP-Redirect-URI when no Nok address was sent', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, _links: { tppRedirect: { href: 'https://hola.example/bg-payment-return' } } });
		vi.mocked(obp_requests.delete).mockResolvedValue(null);
		await expect(actions.refuse(event({ form: { paymentId: 'pay-1' } }))).rejects.toMatchObject({
			location: 'https://hola.example/bg-payment-return'
		});
	});

	it('refuse says nothing was paid only after the cancel succeeded, when there is no TPP address', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, _links: {} });
		vi.mocked(obp_requests.delete).mockResolvedValue(null);
		const result: any = await actions.refuse(event({ form: { paymentId: 'pay-1' } }));
		expect(result).toMatchObject({ refused: true });
	});

	it('refuse still sends the PSU back after a successful cancel when the payment cannot be read again', async () => {
		vi.mocked(obp_requests.delete).mockResolvedValue(null);
		vi.mocked(obp_requests.get).mockRejectedValue(new OBPRequestError(500, 'OBP-50000: boom'));
		const result: any = await actions.refuse(event({ form: { paymentId: 'pay-1' } }));
		expect(result).toMatchObject({ refused: true });
	});

	it('refuse shows the error and does not claim nothing was paid when the cancel fails', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.delete).mockRejectedValue(new OBPRequestError(400, 'OBP-40018: cannot be cancelled'));
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const result: any = await actions.refuse(event({ form: { paymentId: 'pay-1' }, s }));
		expect(result.message).toContain('OBP-40018');
		expect(result.refused).toBeUndefined();
		expect(s.data.bgPaymentAuthorisation).toEqual({ paymentId: 'pay-1', authorisationId: 'auth-1' });
	});

	it('refuse does not claim the payment is cancelled when OBP-API asks for an authorisation of the cancel', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.delete).mockResolvedValue({ transactionStatus: 'ACTC', _links: {} });
		const result: any = await actions.refuse(event({ form: { paymentId: 'pay-1' } }));
		expect(result.message).toMatch(/not cancelled/i);
		expect(result.refused).toBeUndefined();
	});

	it('confirm forgets the authorisation and sends the PSU to the Nok address when SCA failed', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue(lodgedPayment);
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'failed' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		await expect(actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' }, s }))).rejects.toMatchObject({
			status: 303,
			location: 'https://hola.example/bg-payment-refused'
		});
		expect(s.data.bgPaymentAuthorisation).toBeUndefined();
	});

	it('confirm shows a final failure when SCA failed and the TPP left no address', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, _links: {} });
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'failed' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const result: any = await actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' }, s }));
		expect(result).toMatchObject({ failed: true });
		expect(s.data.bgPaymentAuthorisation).toBeUndefined();
	});

	it('confirm treats a payment that is already executed as done, as after a second submission', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, transactionStatus: 'ACCP' });
		// The first submission already forgot the authorisation.
		await expect(actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' } }))).rejects.toMatchObject({
			status: 303,
			location: 'https://hola.example/bg-payment-return'
		});
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('confirm does not send the code for a payment that is no longer waiting', async () => {
		vi.mocked(obp_requests.get).mockResolvedValue({ ...lodgedPayment, transactionStatus: 'REJECTED' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const result: any = await actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' }, s }));
		expect(result.message).toMatch(/REJECTED/);
		expect(obp_requests.put).not.toHaveBeenCalled();
	});

	it('confirm reports success after finalised even when the payment cannot be read', async () => {
		vi.mocked(obp_requests.get).mockRejectedValue(new OBPRequestError(500, 'OBP-50000: boom'));
		vi.mocked(obp_requests.put).mockResolvedValue({ scaStatus: 'finalised' });
		const s = session({ oauth: { access_token: 'psu-token' }, bgPaymentAuthorisation: { paymentId: 'pay-1', authorisationId: 'auth-1' } });
		const result: any = await actions.confirm(event({ form: { paymentId: 'pay-1', otp: '123' }, s }));
		expect(result).toMatchObject({ done: true });
		expect(s.data.bgPaymentAuthorisation).toBeUndefined();
	});
});
