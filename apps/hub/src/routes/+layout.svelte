<!--
  Copyright (C) 2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
  Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
  any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details:
  <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
	import '../app.css';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { NavigationSidebar } from '@obp/shared/components';
	import { m } from '@obp/shared/i18n';
	import type { NavigationItem, NavigationSection } from '@obp/shared/config';
	import { setRoleRequests } from '@obp/shared/roles';
	import { Gauge, House, SquareTerminal } from '@lucide/svelte';

	/**
	 * Every page, in the Portal's and the API Manager's design: the shared sidebar on the left, a bar with the User
	 * and Log out above the page.
	 */
	let { data, children } = $props();

	// The shared role widgets send requests to this app's backend; administrators accept them in the API Manager.
	// Set once: the API Manager's address does not change while the app runs.
	const apiManager = untrack(() => data.apiManagerUrl);
	setRoleRequests({
		requestUrl: '/backend/rbac/entitlement-requests',
		requestsPageUrl: apiManager ? `${apiManager}/rbac/entitlement-requests` : '/dashboard',
		selectBankUrl: '/dashboard'
	});

	let displayMode: 'dark' | 'light' = $state('dark');
	// The Portal's logos: the light one on a light background, the dark one on a dark background.
	const logoUrl = $derived(displayMode === 'dark' ? '/obp_logo.png' : '/logo2x-1.png');
	const loginHref = $derived(
		page.url.pathname === '/' || page.url.pathname.startsWith('/login') ? '/login' : `/login?return_to=${encodeURIComponent(page.url.pathname + page.url.search)}`
	);

	/** What anyone can see, then the staff dashboard for a logged-in User. */
	const menuItems: NavigationItem[] = $derived([
		{ href: '/', label: 'Home', iconComponent: House },
		...(data.user ? [{ href: '/dashboard', label: 'Dashboard', iconComponent: Gauge }] : [])
	]);

	const sections: NavigationSection[] = $derived(
		data.apiManagerUrl
			? [{ id: 'api-manager', label: 'API Manager', iconComponent: SquareTerminal, href: data.apiManagerUrl, external: true, items: [], basePaths: [] }]
			: []
	);

	const footerLinks = [{ href: 'https://github.com/OpenBankProject', label: 'GitHub', iconLight: '/github-mark.svg', iconDark: '/github-mark-white.svg' }];
</script>

<svelte:head>
	<title>Hub</title>
</svelte:head>

<div class="grid h-screen w-full grid-cols-[auto_1fr] grid-rows-[minmax(0,1fr)] divide-x divide-solid ui-border overflow-hidden">
	<NavigationSidebar
		{menuItems}
		{sections}
		{logoUrl}
		logoWidth="70%"
		collapsedLogoUrl="/obp_logo_symbol_only.svg"
		isAuthenticated={data.user !== null}
		currentPathname={page.url.pathname}
		bind:displayMode
		{footerLinks}
		copyrightHolder="TESOBE"
		copyrightStartYear={2011}
	/>
	<div class="h-full min-w-0 ui-glow">
		<div class="flex h-full flex-col backdrop-blur-2xl">
			<div class="z-10 flex shrink-0 items-center justify-end gap-4 px-4 py-2 shadow-md" style="height: 48px;">
				{#if data.user}
					<span data-testid="header-username">{data.user.username}</span>
					<form method="POST" action="/logout">
						<button type="submit" class="btn preset-outlined-surface-500" data-testid="logout">{m.logout()}</button>
					</form>
				{:else}
					<a href={loginHref} class="btn preset-filled-primary-500" data-testid="login">{m.login()}</a>
				{/if}
			</div>
			<main id="content" class="min-h-0 flex-1 overflow-auto px-4 py-8 md:px-8">
				<div class="max-w-5xl">{@render children()}</div>
			</main>
		</div>
	</div>
</div>
