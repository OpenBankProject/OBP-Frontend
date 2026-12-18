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
import { createLogger } from '$shared/utils/logger';
const logger = createLogger('MarkdownHelper');
import MarkdownIt from "markdown-it";

// Prism is loaded dynamically on the client side only — it depends on window/DOM
// and crashes during SSR. On the server, renderMarkdown still works but
// returns code blocks without syntax highlighting.
let Prism: any = null;

if (typeof window !== 'undefined') {
	(async () => {
		const mod = await import('prismjs');
		Prism = mod.default || mod;
		// Language components are side-effect imports that register on the Prism global.
		// They have no type declarations, hence the ignores.
		// @ts-ignore
		await import('prismjs/components/prism-bash');
		// @ts-ignore
		await import('prismjs/components/prism-javascript');
		// @ts-ignore
		await import('prismjs/components/prism-python');
		// @ts-ignore
		await import('prismjs/components/prism-go');
		// @ts-ignore
		await import('prismjs/components/prism-json');
		// @ts-ignore
		await import('prismjs/components/prism-liquid');
		// @ts-ignore
		await import('prismjs/components/prism-markdown');
		// @ts-ignore
		await import('prismjs/components/prism-markup-templating');
		// @ts-ignore
		await import('prismjs/components/prism-php');
		// @ts-ignore
		await import('prismjs/components/prism-scss');
		// @ts-ignore
		await import('prismjs/components/prism-yaml');
		// @ts-ignore
		await import('prismjs/components/prism-markup');
		// @ts-ignore
		await import('prismjs/components/prism-typescript');
		// @ts-ignore
		await import('prismjs/components/prism-http');
	})().catch((error) => {
		// The page still works without code colours, so only note the failure
		logger.warn(`could not load syntax highlighting for code blocks: ${error}`);
	});
}

function _highlightCode(content: string, language: string) {
	if (Prism?.languages[language]) {
		return Prism.highlight(content, Prism.languages[language], language);
	} else {
		logger.warn(`could not highlight ${language} code block, add language to dependencies`);
		return content;
	}
}

export function renderMarkdown(content: string, options?: { linkify?: boolean }) {
	const markdown = new MarkdownIt({
		// Auto-link bare URLs (chat wants this; callers rendering trusted docs
		// keep the default off). Combine with a link-host policy when the
		// content is user-generated — see linkPolicy.ts.
		linkify: options?.linkify ?? false,
		highlight: (str: string, lang: string): string => {
			if (lang && Prism?.languages[lang]) {
				try {
					return `<pre class="language-${lang}"><code>${_highlightCode(str, lang)}</code></pre>`;
				} catch (error) {
					logger.warn(`error hilighting ${lang} code block: ${error}`);
				}
			} else if (!lang) {
				logger.warn('No language specified for code block');
			} else if (Prism && !Prism.languages[lang]) {
				logger.warn(
					`Language ${lang} not recognized or not installed, see imports for this component`
				);
			}

			return `<pre class="language-"><code>${markdown.utils.escapeHtml(str)}</code></pre>`;
		}
	});

	return markdown.render(content);
}
