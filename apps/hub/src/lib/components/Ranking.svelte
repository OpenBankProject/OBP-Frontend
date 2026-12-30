<!--
  Copyright (C) 2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
  Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
  any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details:
  <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
	/** The busiest people, apps or APIs of the period, most calls first. */
	let { title, panel }: { title: string; panel: { data: Array<{ name: string; count: number }> } | { problem: string } | null } = $props();
</script>

<div class="rounded border ui-border/30 p-4" data-testid="ranking">
	<h3 class="h5">{title}</h3>
	{#if panel && 'data' in panel}
		{#if panel.data.length === 0}
			<p class="mt-2 text-sm">No calls in these 30 days.</p>
		{:else}
			<ol class="mt-2 grid grid-cols-[1fr_max-content] gap-x-4 text-sm">
				{#each panel.data as row, i (i)}
					<li class="contents"><span class="truncate" title={row.name}>{row.name}</span><span class="text-end">{row.count.toLocaleString('en-GB')}</span></li>
				{/each}
			</ol>
		{/if}
	{:else if panel && 'problem' in panel}
		<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{panel.problem}</p>
	{/if}
</div>
