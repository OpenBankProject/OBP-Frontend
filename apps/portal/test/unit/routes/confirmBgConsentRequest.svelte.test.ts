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
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import ConsentPage from '$lib/../routes/(protected)/confirm-bg-consent-request/+page.svelte';

const IBAN_A = 'DE02370400440532013111';

// The PageData fields the page reads; cast to satisfy the fuller generated type.
function makeData(overrides = {}) {
	return {
		consentId: 'c0ffee00-0000-4000-8000-000000000001',
		consent: {},
		access: {},
		validUntil: '',
		consumerName: 'Example TPP',
		userIbans: [],
		needsAccountSelection: false,
		globalScope: null,
		hasAccountAccess: false,
		hasBalanceAccess: false,
		hasTransactionAccess: false,
		preSelectedIbans: [],
		...overrides
	} as never;
}

describe('confirm-bg-consent-request page', () => {
	beforeEach(() => {
		document.body.innerHTML = '';
	});

	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('lets the PSU pick accounts and confirm a bank-offered consent', () => {
		render(ConsentPage, {
			props: {
				data: makeData({
					needsAccountSelection: true,
					userIbans: [{ accountId: 'acc-a', bankId: 'bank-1', iban: IBAN_A, label: 'Current' }]
				}),
				form: null
			}
		});

		const confirm = screen.getByTestId('confirm-consent');
		expect(confirm).toHaveAttribute('form', 'confirmForm');
		expect(document.getElementById('confirmForm')).not.toBeNull();
		expect(screen.getByTestId('deny-consent')).toBeInTheDocument();
	});

	it('explains, and offers only Deny, when a bank-offered consent finds no account to pick', () => {
		render(ConsentPage, {
			props: { data: makeData({ needsAccountSelection: true, userIbans: [] }), form: null }
		});

		expect(screen.getByTestId('no-accounts-to-select')).toBeInTheDocument();
		expect(screen.queryByTestId('confirm-consent')).toBeNull();
		expect(screen.getByTestId('deny-consent')).toBeInTheDocument();
	});

	it('says which global scope the consent asks for', () => {
		render(ConsentPage, {
			props: {
				data: makeData({
					globalScope: { key: 'availableAccountsWithBalance', value: 'allAccounts' }
				}),
				form: null
			}
		});

		expect(screen.getByTestId('global-scope-summary')).toHaveTextContent(
			/all your accounts, with their balances/i
		);
	});
});
