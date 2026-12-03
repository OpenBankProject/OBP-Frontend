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
	import { env } from '$env/dynamic/public';
	import { onMount } from 'svelte';

	let htmlContent = $state('');

	// OBP-API's App Directory: every app of this OBP instance, with their status links.
	// OBP-API's root sends browsers to the Portal, so the directory is at /apps.
	const appDirectoryUrl = env.PUBLIC_OBP_BASE_URL ? `${env.PUBLIC_OBP_BASE_URL.replace(/\/+$/, '')}/apps` : '';

	function formatBuildTime(isoString: string): string {
		try {
			const date = new Date(isoString);
			return date.toLocaleString(undefined, { hourCycle: 'h23' });
		} catch {
			return isoString;
		}
	}

	// Default markdown content if environment variable is not set
	const defaultMarkdown = `## About Open Bank Project

The Open Bank Project is an open source API and App store for banks that empowers financial institutions to securely and rapidly enhance their digital offerings using an ecosystem of 3rd party applications and services. The project provides a RESTful API that allows developers to build financial applications on top of banking data.`;

	onMount(async () => {
		// Dynamically import markdown-it to avoid SSR issues
		const MarkdownIt = (await import('markdown-it')).default;
		// html:false: raw HTML in the text is escaped, not rendered.
		const md = new MarkdownIt({
			html: false,
			linkify: true,
			typographer: true
		});

		// Get markdown content from environment variable or use default
		const markdownContent = env.PUBLIC_ABOUT_TEXT || defaultMarkdown;

		// Render markdown to HTML
		htmlContent = md.render(markdownContent);
	});
</script>

<svelte:head>
	<title>About - OBP Portal</title>
	<meta name="description" content="About Open Bank Project Portal" />
</svelte:head>

<div class="flex flex-col space-y-6 p-4">
	<div class="mx-auto w-full max-w-4xl">
		<h1 class="h2" data-testid="about-title">About OBP Portal</h1>

		<!-- The TL;DR and the links are outside the markdown, so they stay when PUBLIC_ABOUT_TEXT replaces it -->
		<h2 class="h3 mt-8" data-testid="tldr-title">TL;DR</h2>
		<p class="mt-4" data-testid="tldr-text">
			Welcome to the Open Bank Project Portal. Here you can register an app to get credentials and find its other apps in the App Directory.
		</p>

		<h2 class="h3 mt-8" data-testid="useful-links-title">Useful Links</h2>
		<ul class="mt-4 list-disc space-y-2 pl-5">
			<li>
				<a
					href="/status"
					class="underline ui-text-brand"
					data-testid="link-status"
				>
					Status
				</a>
				— check the health of this portal and its services
			</li>
			<li>
				<a
					href="/api-explorer"
					class="underline ui-text-brand"
					data-testid="link-api-explorer"
				>
					API Explorer III
				</a>
				— browse, search and call every endpoint this instance serves
			</li>
			{#if appDirectoryUrl}
				<li>
					<a
						href={appDirectoryUrl}
						class="underline ui-text-brand"
						data-testid="link-app-directory"
					>
						App Directory
					</a>
					— every app of this OBP instance, with links to their status
				</li>
			{/if}
			<li>
				<a
					href="https://www.openbankproject.com"
					target="_blank"
					rel="noopener noreferrer"
					class="underline ui-text-brand"
					data-testid="link-website"
				>
					Official Website
				</a>
			</li>
			<li>
				<a
					href="https://github.com/OpenBankProject"
					target="_blank"
					rel="noopener noreferrer"
					class="underline ui-text-brand"
					data-testid="link-github"
				>
					GitHub Organization
				</a>
			</li>
			<li>
				<a
					href={env.PUBLIC_OBP_CHAT_URL || 'https://chat.openbankproject.com'}
					target="_blank"
					rel="noopener noreferrer"
					class="underline ui-text-brand"
					data-testid="link-chat"
				>
					Open Bank Project Chat
				</a>
			</li>
		</ul>

		{#if htmlContent}
			<div class="prose prose-lg mt-8 max-w-none dark:prose-invert">
				{@html htmlContent}
			</div>
		{:else}
			<div class="flex items-center justify-center py-8">
				<p class="ui-muted">Loading...</p>
			</div>
		{/if}

		<h2 class="h3 mt-8" data-testid="license-title">License</h2>
		<p class="mt-4">
			This project is licensed under the AGPL-3.0 and commercial licences from
			<a
				href="https://www.tesobe.com"
				target="_blank"
				rel="noopener noreferrer"
				class="underline ui-text-brand"
				data-testid="link-tesobe">TESOBE GmbH</a
			>
		</p>

		<p class="mt-8 border-t pt-6 text-sm ui-muted ui-border">
			© TESOBE 2011-{Math.max(new Date().getFullYear(), 2026)}. All rights reserved.
		</p>

		<!-- Version Information Footer -->
		<div class="mt-12 border-t pt-8 ui-border">
			<div class="text-sm ui-muted">
				<span class="font-medium">Version:</span>
				<span class="font-mono ui-text">{__APP_VERSION__}</span>
				{#if __GIT_COMMIT__ !== 'unknown'}
					<span class="mx-2">•</span>
					<span class="font-medium">Commit:</span>
					<span class="font-mono ui-text">{__GIT_COMMIT__}</span>
				{/if}
				{#if __GIT_BRANCH__ !== 'unknown'}
					<span class="mx-2">•</span>
					<span class="font-medium">Branch:</span>
					<span class="font-mono ui-text">{__GIT_BRANCH__}</span>
				{/if}
				<span class="mx-2">•</span>
				<span class="font-medium">Built:</span>
				<span class="font-mono ui-text">{formatBuildTime(__BUILD_TIME__)}</span>
				<span class="mx-2">•</span>
				<a
					href="https://github.com/OpenBankProject"
					target="_blank"
					rel="noopener noreferrer"
					class="hover:underline ui-text-brand"
				>
					GitHub
				</a>
			</div>
		</div>
	</div>
</div>