/*
 * Copyright (C) 2026 TESOBE GmbH
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details: <https://www.gnu.org/licenses/>.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { connect } from 'node:net';
import { runnerDir } from './env';

// The runner's fake bank (apps/conformator-runner/dev/fake-bank.mjs), which the example suite is written for.

export const bankBaseUrl = (port: number): string => `https://localhost:${port}/open-banking/v1`;
export const bankDiscoveryUrl = (port: number): string => `https://localhost:${port}/.well-known/openid-configuration`;
export const bankClientId = 'conformator-runner';

/** Makes the runner's credentials for one system, in the runner's credentials folder. */
export function makeCredentials(systemId: string): void {
	execFileSync('bash', ['dev/make-dev-certs.sh', systemId], { cwd: runnerDir, stdio: 'pipe' }); // NOSONAR: end-to-end test helper, run on a developer's machine
}

function portInUse(port: number): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = connect(port, '127.0.0.1');
		socket.once('connect', () => {
			socket.destroy();
			resolve(true);
		});
		socket.once('error', () => resolve(false));
	});
}

/** Starts a fake bank on a port, optionally broken in one way, and waits until it listens. */
export async function startFakeBank(port: number, broken?: 'consent-status' | 'balance-decimals'): Promise<ChildProcess> {
	if (await portInUse(port)) {
		throw new Error(`Port ${port} is already in use. Stop whatever runs there, so the tests can start their own fake bank.`);
	}
	const child = spawn(process.execPath, ['dev/fake-bank.mjs'], {
		cwd: runnerDir,
		env: { ...process.env, FAKE_BANK_PORT: String(port), ...(broken ? { FAKE_BANK_BREAK: broken } : {}) },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(`The fake bank on port ${port} did not start within 15 seconds.`)), 15_000);
		child.stdout?.on('data', (chunk: Buffer) => {
			if (chunk.toString().includes('Fake bank on')) {
				clearTimeout(timer);
				resolve();
			}
		});
		child.once('exit', (code) => {
			clearTimeout(timer);
			reject(new Error(`The fake bank on port ${port} stopped with code ${code}.`));
		});
	});
	return child;
}
