<!--
  Copyright (C) 2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
  Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
  any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details:
  <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
	let { data } = $props();

	const stateOf = (working: boolean | null) => (working === null ? 'Not checked' : working ? 'Working' : 'Not answering');
	const dotOf = (working: boolean | null) => (working === null ? 'bg-surface-400-600' : working ? 'bg-success-500' : 'bg-error-500');
	// The address without its scheme, so the card shows where the application lives
	const hostOf = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
</script>

<h1 class="h2" data-testid="hub-name">{data.name}</h1>

<section class="mt-8" data-testid="catalogue">
	<h2 class="h4">Applications</h2>
	{#if data.apps === null}
		<p class="mt-2 ui-tone-warning rounded p-3" role="alert" data-testid="catalogue-unavailable">The list of applications cannot be read right now. Try again in a minute.</p>
	{:else if data.apps.length === 0}
		<p class="mt-2" data-testid="catalogue-empty">No applications are listed yet.</p>
	{:else}
		<ul class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
			{#each data.apps as app (app.key)}
				<li data-testid="catalogue-app">
					<a class="block h-full rounded-lg p-5 shadow-sm ui-card transition hover:shadow-md hover:brightness-110" href={app.url}>
						<span class="block text-lg font-semibold">{app.name}</span>
						{#if /^https?:\/\//.test(app.url)}
							<span class="mt-1 block truncate text-sm ui-muted">{hostOf(app.url)}</span>
						{/if}
						<span class="mt-3 flex items-center gap-2 text-sm" data-testid="catalogue-app-state">
							<span class="inline-block h-2.5 w-2.5 rounded-full {dotOf(app.working)}" aria-hidden="true"></span>
							{stateOf(app.working)}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</section>
