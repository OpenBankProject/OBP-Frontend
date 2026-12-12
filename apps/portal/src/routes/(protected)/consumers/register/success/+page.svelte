<!--
  Copyright (C) 2025-2026 TESOBE GmbH
  SPDX-License-Identifier: AGPL-3.0-or-later

  This program is free software: you can redistribute it and/or modify
  it under the terms of the GNU Affero General Public License as published by
  the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
  GNU Affero General Public License for more details.

  You should have received a copy of the GNU Affero General Public License
  along with this program. If not, see <https://www.gnu.org/licenses/>.
-->
<script lang="ts">
    import { createLogger } from '@obp/shared/utils';
    const logger = createLogger('ConsumerRegisterSuccessPage');
    const { data } = $props()
    const consumerData = data.consumerData || {};
    const apiHost: string = data.apiHost || '';
    // OBP-API enables a Consumer registered here only when its consumers_enabled_by_default prop allows it
    const isDisabled = consumerData.enabled === false;
    // The credentials are shown once: the cookie that brings them is deleted as the page loads, so after a reload
    // (or an old link) there is nothing to show
    const hasCredentials = Object.keys(consumerData).length > 0;

    let copied = $state(false)

    // The words of a label written in capitals, as people write them: consumer_id → Consumer ID
    const ACRONYMS: Record<string, string> = { id: 'ID', api: 'API', url: 'URL', uri: 'URI', obp: 'OBP', jwt: 'JWT', oidc: 'OIDC' };
    // Shown under OBP's own names, as people type them into config files and API calls
    const KEPT_AS_FIELD_NAMES = new Set(['consumer_id', 'consumer_key', 'consumer_secret', 'redirect_url']);
    // A field name as a label: created_by_user → Created By User, app_name → App Name. The fields above keep their
    // names. Only what is shown changes: the copied credentials keep OBP's field names.
    function labelOf(fieldName: string): string {
        if (KEPT_AS_FIELD_NAMES.has(fieldName)) return fieldName;
        return fieldName.split('_').filter(Boolean)
            .map((word) => ACRONYMS[word.toLowerCase()] ?? word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    async function clickToCopy() {
        const lines = Object.entries(consumerData)
            .map(([key, value]) => `${key}: ${value}`);
        // The API host goes first, so the copied credentials say where they work
        const formattedCredentials = (apiHost ? [`api_host: ${apiHost}`, ...lines] : lines)
            .join('\n');

        try {
            await navigator.clipboard.writeText(formattedCredentials)
            copied = true

            setTimeout(() => {
                copied = false
            }, 2000)
        } catch (error) {
            logger.error('Failed to copy credentials:', error)
        }
    }
</script>

<div
	class="card ui-panel ui-border mx-auto my-10 flex max-w-md flex-col divide-y border-[1px] shadow-lg sm:max-w-2xl lg:max-w-3xl"
>
	<header class="py-4">
		<h1 class="h4 text-center">Consumer registration success</h1>
	</header>
	<article class="space-y-4 p-4">
        {#if !hasCredentials}
        <p class="text-center" data-testid="consumer-credentials-gone">
            The credentials of a new Consumer are shown only once, straight after you register it, and are not kept.
            If you did not save them, <a class="anchor" href="/consumers/register">register a new Consumer</a>.
        </p>
        {:else}
        <p class="text-center text-xl">
            Save these credentials securely.
        </p>
        <p class="text-center ui-text-warning">
            You will not be able to retrieve them again.
        </p>
        {#if isDisabled}
            <div class="rounded-lg p-3 ui-tone-warning" role="alert" data-testid="consumer-disabled-warning">
                <p class="text-sm ui-text-warning">
                    This Consumer is disabled. Its key and secret will not work until an administrator enables it.
                    Ask an administrator of this API to enable Consumer ID <code>{consumerData.consumer_id}</code>.
                </p>
            </div>
        {/if}
        <div class="ui-card shadow-md rounded-lg p-4 m-1.5">
            {#if apiHost}
                <p class="mb-2" data-testid="consumer-api-host">
                    <strong class="ui-link">OBP API Host:</strong> {apiHost}
                </p>
            {/if}
            <!-- overflow-wrap anywhere: a long value with no spaces (a key, a secret, created_by_user) wraps inside the card -->
            <ul class="list-inside space-y-2 [overflow-wrap:anywhere]">
                {#each Object.entries(consumerData) as [key, value]}
                    {#if key === 'created_by_user'}
                    <li>
                        <strong class="ui-link">{labelOf(key)}:</strong> {JSON.stringify(value, null, 1)}
                    </li>
                    {:else}
                    <li>
                        <strong class="ui-link">{labelOf(key)}:</strong> {value}
                    </li>
                    {/if}
                {/each}
            </ul>

            <div class="mt-4 text-center">
                <button
                    class="btn preset-filled-primary-500"
                    onclick={clickToCopy}
                    disabled={copied}
                    aria-label="Copy credentials to clipboard"
                >
                    {copied ? 'Copied!' : 'Click to Copy Credentials'}
                </button>
            </div>
        </div>
        {/if}
	</article>
</div>
