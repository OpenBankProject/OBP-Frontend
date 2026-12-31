<!--
  Copyright (C) 2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
  Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
  any later version. It is distributed WITHOUT ANY WARRANTY; see the GNU Affero General Public License for details:
  <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
	import { PageRoleCheck } from '@obp/shared/components';
	import {
		ROLE_AGGREGATE_METRICS,
		ROLE_CONSENT_COUNTS,
		ROLE_GET_CONSUMERS,
		ROLE_READ_METRICS,
		ROLE_SIGN_IN_COUNTS,
		ROLE_USER_COUNTS
	} from '$lib/dashboardRoles';
	import DailyBars from '$lib/components/DailyBars.svelte';
	import Ranking from '$lib/components/Ranking.svelte';

	let { data } = $props();
	const d = $derived(data.dashboard);
	const need = (role: string) => [{ role }];

	// The month before this one, as YYYY-MM, offered first for the report
	const lastMonth = (() => {
		const date = new Date();
		date.setUTCDate(1);
		date.setUTCMonth(date.getUTCMonth() - 1);
		return date.toISOString().slice(0, 7);
	})();
	const number = (value: number) => value.toLocaleString('en-GB');
</script>

<h1 class="h2">Dashboard</h1>
<p class="mt-2 text-sm" data-testid="dashboard-period">The last 30 days, {d.from} to {d.to}. Days start at midnight UTC.</p>

<section class="mt-6" data-testid="panel-people">
	<h2 class="h4">People</h2>
	<div class="mt-2 grid gap-4 md:grid-cols-2">
		<div class="rounded border ui-border/30 p-4">
			<h3 class="h5">Sign-ins</h3>
			<PageRoleCheck userEntitlements={data.userEntitlements} required={need(ROLE_SIGN_IN_COUNTS)} requirementType="AND">
				{#if d.signIns && 'data' in d.signIns}
					<p class="mt-2" data-testid="sign-ins"><span class="text-2xl font-semibold">{number(d.signIns.data.sign_ins)}</span> sign-ins by {number(d.signIns.data.users_signed_in)} people</p>
					<DailyBars label="Sign-ins each day" values={d.signIns.data.days.map((day) => ({ date: day.date, value: day.sign_ins }))} />
				{:else if d.signIns && 'problem' in d.signIns}
					<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{d.signIns.problem}</p>
				{/if}
			</PageRoleCheck>
		</div>
		<div class="rounded border ui-border/30 p-4">
			<h3 class="h5">New users</h3>
			<PageRoleCheck userEntitlements={data.userEntitlements} required={need(ROLE_USER_COUNTS)} requirementType="AND">
				{#if d.users && 'data' in d.users}
					<p class="mt-2" data-testid="new-users"><span class="text-2xl font-semibold">{number(d.users.data.users_created)}</span> new, {number(d.users.data.total_users)} in all</p>
					<DailyBars label="New users each day" values={d.users.data.days.map((day) => ({ date: day.date, value: day.users_created }))} />
				{:else if d.users && 'problem' in d.users}
					<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{d.users.problem}</p>
				{/if}
			</PageRoleCheck>
		</div>
	</div>
</section>

<section class="mt-8" data-testid="panel-usage">
	<h2 class="h4">Use of the APIs</h2>
	<div class="mt-2 grid gap-4 md:grid-cols-3">
		<div class="rounded border ui-border/30 p-4">
			<h3 class="h5">API calls</h3>
			<PageRoleCheck userEntitlements={data.userEntitlements} required={need(ROLE_AGGREGATE_METRICS)} requirementType="AND">
				{#if d.usage && 'data' in d.usage}
					<dl class="mt-2 grid grid-cols-[1fr_max-content] gap-x-4 text-sm" data-testid="usage">
						<dt>Calls</dt><dd class="text-end">{number(d.usage.data.calls)}</dd>
						<dt>People calling</dt><dd class="text-end">{number(d.usage.data.users)}</dd>
						<dt>Apps calling</dt><dd class="text-end">{number(d.usage.data.apps)}</dd>
						<dt>Calls under a consent</dt><dd class="text-end">{number(d.usage.data.consent_calls)}</dd>
						<dt>Average answer time</dt><dd class="text-end">{number(d.usage.data.average_ms)} ms</dd>
					</dl>
				{:else if d.usage && 'problem' in d.usage}
					<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{d.usage.problem}</p>
				{/if}
				{#if d.errorsAndResponseTimes && 'data' in d.errorsAndResponseTimes}
					<dl class="grid grid-cols-[1fr_max-content] gap-x-4 text-sm" data-testid="errors-and-response-times">
						<dt>Answered with an error</dt><dd class="text-end">{number(d.errorsAndResponseTimes.data.errors)}</dd>
						<dt>95% answered within</dt><dd class="text-end">{number(d.errorsAndResponseTimes.data.percentile_95_ms)} ms</dd>
					</dl>
				{:else if d.errorsAndResponseTimes && 'problem' in d.errorsAndResponseTimes}
					<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{d.errorsAndResponseTimes.problem}</p>
				{/if}
			</PageRoleCheck>
		</div>
		<div class="rounded border ui-border/30 p-4">
			<h3 class="h5">Apps</h3>
			<PageRoleCheck userEntitlements={data.userEntitlements} required={need(ROLE_GET_CONSUMERS)} requirementType="AND">
				{#if d.apps && 'data' in d.apps}
					<dl class="mt-2 grid grid-cols-[1fr_max-content] gap-x-4 text-sm" data-testid="apps">
						<dt>Registered</dt><dd class="text-end">{number(d.apps.data.total)}</dd>
						<dt>Enabled</dt><dd class="text-end">{number(d.apps.data.enabled)}</dd>
						<dt>Registered in these 30 days</dt><dd class="text-end">{number(d.apps.data.created_in_period)}</dd>
					</dl>
				{:else if d.apps && 'problem' in d.apps}
					<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{d.apps.problem}</p>
				{/if}
			</PageRoleCheck>
		</div>
		<div class="rounded border ui-border/30 p-4">
			<h3 class="h5">Consents</h3>
			<PageRoleCheck userEntitlements={data.userEntitlements} required={need(ROLE_CONSENT_COUNTS)} requirementType="AND">
				{#if d.consents && 'data' in d.consents}
					<dl class="mt-2 grid grid-cols-[1fr_max-content] gap-x-4 text-sm" data-testid="consents">
						<dt>Given</dt><dd class="text-end">{number(d.consents.data.created)}</dd>
						<dt>Withdrawn</dt><dd class="text-end">{number(d.consents.data.revoked)}</dd>
						<dt>Expired</dt><dd class="text-end">{number(d.consents.data.expired)}</dd>
					</dl>
				{:else if d.consents && 'problem' in d.consents}
					<p class="mt-2 ui-tone-error rounded p-2 text-sm" role="alert">{d.consents.problem}</p>
				{/if}
			</PageRoleCheck>
		</div>
	</div>
</section>

<section class="mt-8" data-testid="panel-busiest">
	<h2 class="h4">Busiest</h2>
	<PageRoleCheck userEntitlements={data.userEntitlements} required={need(ROLE_READ_METRICS)} requirementType="AND">
		<div class="mt-2 grid gap-4 md:grid-cols-3">
			<Ranking title="People" panel={d.busiestUsers} />
			<Ranking title="Apps" panel={d.busiestApps} />
			<Ranking title="APIs" panel={d.busiestApis} />
		</div>
	</PageRoleCheck>
</section>

<section class="mt-8" data-testid="panel-report">
	<h2 class="h4">Monthly report</h2>
	<p class="mt-2 text-sm">A CSV file with each day's sign-ins, the people who signed in and the new users, and the month's totals.</p>
	<form class="mt-2 flex items-end gap-2" method="GET" action="/dashboard/report.csv">
		<label class="label">
			<span class="text-sm">Month</span>
			<input class="input" type="month" name="month" value={lastMonth} required />
		</label>
		<button class="btn preset-filled-primary-500" type="submit">Download</button>
	</form>
</section>
