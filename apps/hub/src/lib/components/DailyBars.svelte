<!--
  Copyright (C) 2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
  Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
  any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details:
  <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
	/** A small bar chart of one value a day; each bar's title gives its date and value. */
	let { label, values }: { label: string; values: Array<{ date: string; value: number }> } = $props();

	const highest = $derived(Math.max(1, ...values.map((day) => day.value)));
	const barWidth = $derived(100 / Math.max(1, values.length));
</script>

<svg class="mt-3 h-24 w-full" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={label}>
	{#each values as day, i (day.date)}
		{@const height = (day.value / highest) * 38}
		<rect x={i * barWidth + barWidth * 0.1} y={40 - height} width={barWidth * 0.8} height={Math.max(height, 0.4)} class="fill-primary-500">
			<title>{day.date}: {day.value}</title>
		</rect>
	{/each}
</svg>
<div class="flex justify-between text-xs ui-muted">
	<span>{values[0]?.date ?? ''}</span>
	<span>{values[values.length - 1]?.date ?? ''}</span>
</div>
