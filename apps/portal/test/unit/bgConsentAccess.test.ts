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
import { describe, it, expect } from 'vitest';
import {
	bankOfferedSelection,
	consentBankIdOf,
	hasGlobalScope,
	needsPsuAccountSelection,
	normaliseIban,
	psuIbanAccountsOf,
	type PsuIbanAccount
} from '$lib/server/bgConsentAccess';

const IBAN_A = 'DE02370400440532013111';
const IBAN_B = 'DE89370400440532013000';
const IBAN_C = 'FR7630006000011234567890189';

const psuAccounts: PsuIbanAccount[] = [
	{ accountId: 'acc-a', bankId: 'bank-1', iban: IBAN_A, label: 'Current' },
	{ accountId: 'acc-b', bankId: 'bank-1', iban: IBAN_B, label: 'Savings' },
	{ accountId: 'acc-c', bankId: 'bank-2', iban: IBAN_C, label: 'Other bank' }
];

describe('needsPsuAccountSelection', () => {
	it('is true for a bank-offered consent (lists present and empty)', () => {
		expect(needsPsuAccountSelection({ accounts: [], balances: [], transactions: [] })).toBe(true);
		expect(needsPsuAccountSelection({ accounts: [] })).toBe(true);
	});

	it('is false when the consent names an IBAN in any list', () => {
		expect(needsPsuAccountSelection({ accounts: [{ iban: IBAN_A }] })).toBe(false);
		// A balances-only consent names its accounts in `balances`.
		expect(needsPsuAccountSelection({ balances: [{ iban: IBAN_A }] })).toBe(false);
		expect(needsPsuAccountSelection({ accounts: [], balances: [{ iban: IBAN_A }] })).toBe(false);
	});

	it('is false for a global scope, which OBP-API binds at SCA', () => {
		expect(needsPsuAccountSelection({ availableAccounts: 'allAccounts' })).toBe(false);
		expect(needsPsuAccountSelection({ accounts: [], availableAccounts: 'allAccounts' })).toBe(
			false
		);
		expect(
			needsPsuAccountSelection({ allPsd2: 'allAccounts' } as Record<string, unknown> as never)
		).toBe(false);
	});

	it('is false for a consent with no access at all', () => {
		expect(needsPsuAccountSelection({})).toBe(false);
		expect(needsPsuAccountSelection(undefined)).toBe(false);
	});
});

describe('hasGlobalScope', () => {
	it('recognises the three global scopes and nothing else', () => {
		expect(hasGlobalScope({ availableAccounts: 'allAccounts' })).toBe(true);
		expect(hasGlobalScope({ availableAccountsWithBalance: 'allAccounts' } as never)).toBe(true);
		expect(hasGlobalScope({ allPsd2: 'allAccounts' } as never)).toBe(true);
		expect(hasGlobalScope({ accounts: [] })).toBe(false);
		expect(hasGlobalScope({ availableAccounts: '' })).toBe(false);
	});
});

describe('psuIbanAccountsOf', () => {
	it('keeps the accounts with an IBAN routing and maps them', () => {
		const accounts = [
			{
				id: 'acc-a',
				bank_id: 'bank-1',
				label: 'Current',
				account_routings: [
					{ scheme: 'AccountNumber', address: '123' },
					{ scheme: 'IBAN', address: IBAN_A }
				]
			},
			{
				id: 'acc-x',
				bank_id: 'bank-1',
				account_routings: [{ scheme: 'AccountNumber', address: '9' }]
			},
			{ id: 'acc-y', bank_id: 'bank-1' }
		];
		expect(psuIbanAccountsOf(accounts)).toEqual([
			{ accountId: 'acc-a', bankId: 'bank-1', iban: IBAN_A, label: 'Current' }
		]);
		expect(psuIbanAccountsOf(undefined)).toEqual([]);
	});
});

describe('consentBankIdOf', () => {
	it('returns the bank of the first view that has one', () => {
		expect(
			consentBankIdOf({
				views: [
					{ bank_id: '', account_id: 'x', view_id: 'v' },
					{ bank_id: 'bank-1', account_id: 'acc-a', view_id: 'v' }
				]
			})
		).toBe('bank-1');
	});

	it('returns an empty string when the consent has no views', () => {
		expect(consentBankIdOf({ views: [] })).toBe('');
		expect(consentBankIdOf({})).toBe('');
		expect(consentBankIdOf(undefined)).toBe('');
	});
});

describe('normaliseIban', () => {
	it('drops spaces and upper-cases', () => {
		expect(normaliseIban(' de02 3704 0044 0532 0131 11 ')).toBe(IBAN_A);
		expect(normaliseIban(null)).toBe('');
	});
});

describe('bankOfferedSelection', () => {
	const bankOffered = { accounts: [], balances: [], transactions: [] };

	it('builds the access from the consent lists and the PSU accounts, with the bank of those accounts', () => {
		const result = bankOfferedSelection(bankOffered, [IBAN_A, IBAN_B], psuAccounts);
		expect(result).toEqual({
			ok: true,
			bankId: 'bank-1',
			access: {
				accounts: [{ iban: IBAN_A }, { iban: IBAN_B }],
				balances: [{ iban: IBAN_A }, { iban: IBAN_B }],
				transactions: [{ iban: IBAN_A }, { iban: IBAN_B }]
			}
		});
	});

	it('only fills the lists the consent asked for', () => {
		const result = bankOfferedSelection({ accounts: [] }, [IBAN_A], psuAccounts);
		expect(result).toEqual({
			ok: true,
			bankId: 'bank-1',
			access: { accounts: [{ iban: IBAN_A }] }
		});
	});

	it('leaves out `accounts` when the consent has no accounts list', () => {
		// OBP-API refuses a list the consent does not have (OBP-35063).
		const result = bankOfferedSelection({ balances: [], transactions: [] }, [IBAN_A], psuAccounts);
		expect(result).toEqual({
			ok: true,
			bankId: 'bank-1',
			access: { balances: [{ iban: IBAN_A }], transactions: [{ iban: IBAN_A }] }
		});
	});

	it('matches IBANs regardless of spacing and case, and de-duplicates', () => {
		const result = bankOfferedSelection(
			{ accounts: [] },
			['de02 3704 0044 0532 0131 11', IBAN_A],
			psuAccounts
		);
		expect(result).toEqual({
			ok: true,
			bankId: 'bank-1',
			access: { accounts: [{ iban: IBAN_A }] }
		});
	});

	it('refuses an empty selection', () => {
		expect(bankOfferedSelection(bankOffered, [], psuAccounts)).toMatchObject({ ok: false });
		expect(bankOfferedSelection(bankOffered, ['  '], psuAccounts)).toMatchObject({ ok: false });
	});

	it('refuses an IBAN that is not one of the PSU accounts', () => {
		const result = bankOfferedSelection(
			bankOffered,
			[IBAN_A, 'GB33BUKB20201555555555'],
			psuAccounts
		);
		expect(result).toEqual({
			ok: false,
			message: 'One of the selected accounts is not one of your accounts.'
		});
	});

	it('refuses accounts at more than one bank', () => {
		const result = bankOfferedSelection(bankOffered, [IBAN_A, IBAN_C], psuAccounts);
		expect(result).toEqual({ ok: false, message: 'Please select accounts at one bank only.' });
	});
});
