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
	import { onMount, onDestroy } from 'svelte';
	import { m } from '$shared/i18n';
	import { SvelteSet } from 'svelte/reactivity';
	import { ShieldUserIcon, ShieldCheck } from '@lucide/svelte';
	import { Dialog, Portal } from '@skeletonlabs/skeleton-svelte';
	import { createLogger } from '$shared/utils/logger';

	const logger = createLogger('OpeyChat');

	import { CookieAuthStrategy } from '$shared/opey/services/AuthStrategy';
	import { ChatState, type ChatStateSnapshot } from '$shared/opey/state/ChatState';
	import { RestChatService } from '$shared/opey/services/RestChatService';
	import { ChatController } from '$shared/opey/controllers/ChatController';
	import { SessionState, type SessionSnapshot } from '$shared/opey/state/SessionState';
	import { OpeySessionService } from '$shared/opey/services/OpeySessionService';
	import { SessionController } from '$shared/opey/controllers/SessionController';
	import type { BaseMessage, ToolMessage, ClientToolHandler } from '$shared/opey/types';
	import type { OBPConsentInfo } from '$shared/obp/types';
	import { healthCheckRegistry } from '$shared/health-check/HealthCheckRegistry';
	import {
		LIGHT_CLASS,
		connectionLight,
		servicesLight,
		modelInUse,
		sessionLight,
		serverHint,
		browserHint,
		servicesHint,
		sessionHint,
		getOpeyStatusLinks,
		type Light,
		type OpeyServiceStatus
	} from '$shared/opey/statusLights';

	// Import other components
	import { ToolError, ObpApiResponse, DefaultToolResponse } from './tool-messages';
	import ChatMessage from './ChatMessage.svelte';
	import NewEntitlementsNotice from './NewEntitlementsNotice.svelte';
	import {
		summariseConsentJwt,
		addGrantedConsent,
		activeConsents,
		setConsentReferenceId,
		type GrantedConsentSummary
	} from '$shared/opey/utils/consentSummary';
	import { CircleArrowUp, StopCircle, type Icon as IconType } from '@lucide/svelte';
	import { toast } from '$shared/utils/toastService';
	import type { Snippet } from 'svelte';

	// Interface for chat options
	export type SuggestedQuestion = {
		questionString: string; // the actual question that will be sent to the chatbot i.e. 'How do I authenticate?'
		pillTitle: string; // the title that will appear in the UI i.e 'Authentication'
		icon?: typeof IconType; // Optional, an icon to display in the pill
	};
	export interface OpeyChatOptions {
		// Same-origin prefix of the app's Opey proxy (auth, stream, status, ...). Every call the
		// chat makes goes through it, so the app server is the one place all Opey traffic passes.
		// Default '/backend/opey'.
		proxyBaseUrl?: string;
		// Opey's own public URL, shown in the connection popover so a user can open Opey's
		// /status themselves. Informational only: the chat never calls it.
		baseUrl?: string;
		displayHeader: boolean; // Whether to display the header with the logo and title
		currentlyActiveUserName: string; // Optional name of the currently active user
		suggestedQuestions: SuggestedQuestion[]; // List of suggested questions to display
		displayConnectionPips: boolean; // Whether to display connection status pips
		initialAssistantMessage?: string;
		initialUserMessage?: string; // Auto-send this message when session is ready
		currentConsentInfo?: OBPConsentInfo; // Consent info for the status pip
		// Endpoint for the new-entitlements notice (defaults to the generic OBP
		// proxy both apps serve). Set to '' to disable the notice entirely.
		entitlementsUrl?: string;
		// Browser-reachable OBP /my/consents listing, used to resolve the
		// consent_reference_id of consents granted to Opey (it is not a JWT claim).
		// Defaults to the generic OBP proxy. Set to '' to skip the lookup.
		consentsUrl?: string;
		// When set, the consent label under the input is just a link to this page (e.g. the Portal's consents page),
		// with no details and no lookup; consentsUrl is then not used.
		consentsPageHref?: string;
		// Metrics page that accepts ?consent_reference_id=...; when set, the consent
		// indicator under the input links each reference id to its call log.
		consentMetricsHref?: string;
		// Whether to show a box for each tool Opey calls (List Endpoints by Tag, OBP API Request, ...). Default true.
		// When false, only the tool calls waiting for the user (a consent to give, a call to approve) are shown.
		showToolCalls?: boolean;
		// When set, the conversation is saved in this browser tab under this name and comes back after a page reload.
		// It is kept until the tab is closed. Use a name per user, so one user never sees another's conversation.
		rememberAs?: string;
		// The text shown in the empty message box once the user is logged in. Default: about the OBP API at first, then
		// "Ask me anything...".
		inputPlaceholder?: string;
		headerClasses?: string; // Optional classes for the header
		footerClasses?: string;
		bodyClasses?: string;
	}
	interface Props {
		opeyChatOptions?: Partial<OpeyChatOptions>; // Optional chat options to customize the component
		userAuthenticated?: boolean; // Optional prop to indicate if the user is authenticated
		splash?: Snippet; // If set, will render the splash screen snippet until the first message is sent
		// upon which the splash screen will dissapear
		belowSuggestions?: Snippet; // If set, rendered directly below the suggested-question pills
		currentBankId?: string; // UI-selected bank, sent to Opey as default-bank context per message
		// Client-executed tools this page can perform (e.g. set_form_fields writing
		// into a form). Keys are tool names; only declared tools are registered into
		// Opey's graph, so pages without handlers never receive client_tool_call events.
		clientTools?: Record<string, ClientToolHandler>;
		// Live description of the page (form fields, types, current values). Called
		// per message so it always reflects what the user currently sees.
		clientContext?: () => string;
		// Called with the number of messages whenever the conversation changes, e.g. so a panel can stay small while
		// the conversation is empty.
		onMessageCount?: (count: number) => void;
	}
	// Default chat options (baseUrl must be supplied by the consuming app)
	const defaultChatOptions: Omit<OpeyChatOptions, 'baseUrl'> = {
		displayHeader: true,
		currentlyActiveUserName: 'Guest',
		displayConnectionPips: true,
		suggestedQuestions: []
	};

	let {
		opeyChatOptions,
		userAuthenticated = false,
		splash,
		belowSuggestions,
		currentBankId = '',
		clientTools,
		clientContext,
		onMessageCount
	}: Props = $props();
	// Merge default options with the provided options
	const options = { ...defaultChatOptions, ...opeyChatOptions } as OpeyChatOptions;

	/** A tool call is hidden when the app turned tool calls off, unless it waits for the user's consent or approval. */
	function isShown(message: { role: string }): boolean {
		if (message.role !== 'tool' || options.showToolCalls !== false) return true;
		const tool = message as ToolMessage;
		return !!(tool.waitingForConsent || tool.waitingForApproval);
	}

	const opeyProxyBase = (options.proxyBaseUrl ?? '/backend/opey').replace(/\/$/, '');

	// Initialize session state and services

	const sessionState = new SessionState();
	const sessionService = new OpeySessionService(`${opeyProxyBase}/auth`);
	const sessionController = new SessionController(sessionService, sessionState);

	const chatState = new ChatState();
	const chatService = new RestChatService(
		opeyProxyBase,
		new CookieAuthStrategy(),
		// Resolved per message — closure reads the current prop values at send time.
		() => {
			const context: Record<string, unknown> = {};
			if (currentBankId) context.current_bank_id = currentBankId;
			const toolNames = Object.keys(clientTools ?? {});
			if (toolNames.length > 0) {
				context.client_tools = toolNames;
				const pageContext = clientContext?.();
				if (pageContext) context.client_context = pageContext;
			}
			return context;
		}
	);
	const chatController = new ChatController(chatService, chatState);
	// Handlers are read through the controller at event time; keep them current.
	$effect(() => {
		chatController.setClientToolHandlers(clientTools);
	});

	let session: SessionSnapshot = $state({ isAuthenticated: userAuthenticated, status: 'ready' });
	let chat: ChatStateSnapshot = $state({ threadId: '', messages: [], tokenUsage: null, conversationRecord: null });
	let unsubscribeSession: (() => void) | undefined;
	let unsubscribeChat: (() => void) | undefined;

	// Finished tool calls fold into "…" so the answer is easier to read. A tool call
	// stays a panel when the user had its panel open as it finished, or when the
	// user clicked its "…" to see it again.
	const toolCallIdsKeptAsPanels = new SvelteSet<string>();
	// Tool calls the user brought back from "…": their panels open straight away.
	const reopenedToolCallIds = new SvelteSet<string>();

	function isFinishedToolCall(tool: ToolMessage): boolean {
		return (
			!!tool.toolOutput &&
			!tool.isStreaming &&
			!tool.waitingForApproval &&
			!tool.waitingForConsent &&
			tool.status !== 'error' &&
			tool.approvalStatus !== 'denied' &&
			tool.consentStatus !== 'denied'
		);
	}

	// A finished tool call folds only once Opey's answer text is on screen below it, or once Opey
	// has stopped, so the chat never shows an empty gap while the answer is on its way.
	function isFolded(message: BaseMessage, answerShownAfter: boolean): boolean {
		if (message.role !== 'tool') return false;
		const tool = message as ToolMessage;
		return (
			isFinishedToolCall(tool) &&
			!toolCallIdsKeptAsPanels.has(tool.toolCallId) &&
			(answerShownAfter || !opeyIsWorking)
		);
	}

	let opeyIsWorking = $derived(chat.messages.some((m) => m.isStreaming || m.isLoading));

	// Opening a panel before its tool call finishes keeps it as a panel; closing it again lets it fold.
	function handleToolExpandedChange(toolCallId: string, expanded: boolean) {
		const tool = chatState.getToolMessageByCallId(toolCallId);
		if (tool && isFinishedToolCall(tool)) return;
		if (expanded) toolCallIdsKeptAsPanels.add(toolCallId);
		else toolCallIdsKeptAsPanels.delete(toolCallId);
	}

	function handleUnfoldTool(toolCallId: string) {
		reopenedToolCallIds.add(toolCallId);
		toolCallIdsKeptAsPanels.add(toolCallId);
	}

	// Opey starts an assistant message each time it calls tools, often with no text. Until it has
	// text we hide it: it would only show a divider line and an empty space, and would split the
	// row of "…". The "Thinking..." message (isLoading) still shows.
	function isEmptyAssistantMessage(message: BaseMessage): boolean {
		return (
			message.role === 'assistant' &&
			!message.message.trim() &&
			!message.isLoading &&
			!message.error
		);
	}

	// One row per message, except that folded tool calls next to each other share one row of "…".
	type ChatRow = {
		message: BaseMessage;
		previousMessageRole?: string;
		foldedTools?: ToolMessage[];
	};
	let chatRows = $derived.by(() => {
		// answerShownAfter[i]: some message after message i is assistant text on screen.
		const answerShownAfter: boolean[] = new Array(chat.messages.length).fill(false);
		for (let i = chat.messages.length - 2; i >= 0; i--) {
			const next = chat.messages[i + 1];
			answerShownAfter[i] =
				answerShownAfter[i + 1] || (next.role === 'assistant' && !!next.message.trim());
		}
		const rows: ChatRow[] = [];
		let previousShownRow: ChatRow | undefined;
		chat.messages.forEach((message, index) => {
			if (!isShown(message) || isEmptyAssistantMessage(message)) return;
			const folded = isFolded(message, answerShownAfter[index]);
			if (folded && previousShownRow?.foldedTools) {
				previousShownRow.foldedTools.push(message as ToolMessage);
				return;
			}
			const row: ChatRow = {
				message,
				previousMessageRole: previousShownRow?.message.role,
				foldedTools: folded ? [message as ToolMessage] : undefined
			};
			rows.push(row);
			previousShownRow = row;
		});
		return rows;
	});

	// Track pending approvals for batch handling
	let pendingApprovalTools = $derived.by(() => {
		return chat.messages.filter(
			(m) => m.role === 'tool' && (m as ToolMessage).waitingForApproval
		) as ToolMessage[];
	});

	// Successful tool calls are the moments the user can gain entitlements
	// mid-session (e.g. creating a bank auto-grants CanCreateEntitlementAtOneBank
	// at that bank). The count feeds NewEntitlementsNotice as its re-check signal.
	let completedToolCallCount = $derived(
		chat.messages.filter((m) => m.role === 'tool' && (m as ToolMessage).status === 'success')
			.length
	);

	// Consents Opey has been granted in this chat, decoded from the JWTs as they
	// pass through handleConsent. Shown beside NewEntitlementsNotice so the user
	// can see what each frozen consent actually embeds versus what they now hold.
	let grantedConsents: GrantedConsentSummary[] = $state([]);
	let liveConsents = $derived(activeConsents(grantedConsents));

	// Most recent grant = the consent Opey is using for its current work.
	let currentConsent = $derived(liveConsents.length > 0 ? liveConsents[liveConsents.length - 1] : null);
	let consentIndicatorOpen = $state(false);

	/**
	 * consent_reference_id is not in the JWT, only in the /my/consents listing
	 * (jti == consent_id, so the match is exact). The consent_id itself is a credential and is never shown:
	 * the indicator says "resolving…" until the reference id is known.
	 */
	async function resolveConsentReferenceId(consentId: string) {
		const url = options.consentsUrl ?? '/proxy/obp/v5.1.0/my/consents';
		if (url === '') return;
		try {
			const res = await fetch(url, { headers: { Accept: 'application/json' } });
			if (!res.ok) return;
			const data = await res.json();
			const match = (Array.isArray(data?.consents) ? data.consents : []).find(
				(c: any) => c?.consent_id === consentId
			);
			if (typeof match?.consent_reference_id === 'string' && match.consent_reference_id) {
				grantedConsents = setConsentReferenceId(grantedConsents, consentId, match.consent_reference_id);
			}
		} catch (error) {
			logger.debug('consent_reference_id lookup failed:', error);
		}
	}

	/** The time, with the date when it is not today: "01:51 PM", or "2 Nov, 01:51 PM". */
	function formatConsentExpiry(ms: number | null): string {
		if (ms === null) return 'unknown';
		const at = new Date(ms);
		const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
		return at.toDateString() === new Date().toDateString()
			? time
			: `${at.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
	}

	// Server-side Opey connection status (does the app server reach OPEY_BASE_URL?)
	let serverConnectionStatus: 'healthy' | 'unhealthy' | 'degraded' | 'unknown' = $state('unknown');
	// Browser-side Opey connection status: can this browser reach Opey through the app's
	// proxy (the route the chat itself uses to send messages)?
	let browserConnectionStatus: 'healthy' | 'unhealthy' | 'unknown' = $state('unknown');
	// OBP-MCP outbound auth mode (oauth | consent | none) — reported by Opey's /status,
	// originally sourced from OBP-MCP's own /status. null until the first probe completes.
	let obpMcpAuthMode: string | null = $state(null);
	// Opey's own /status (overall and each component), read through the proxy. null until it answers.
	let opeyServiceStatus: OpeyServiceStatus | null = $state(null);
	let healthCheckInterval: ReturnType<typeof setInterval> | null = null;

	// Underlying error text per check, surfaced in the click-pip debug popovers below
	// (so the user sees the *real* failure, not a generic "after N attempts" message).
	let serverHealthError: string | null = $state(null);
	let browserHealthError: string | null = $state(null);
	// Which pip's debug popover is currently open (mutually exclusive).
	// Where each light links to; see setOpeyStatusLinks.
	const statusLinks = getOpeyStatusLinks();
	// The light being hovered, and where to show its words: drawn in a Portal so no container clips or covers it.
	type LightId = 'server' | 'browser' | 'services' | 'auth';
	let hoveredLight: { id: LightId; top: number; right: number } | null = $state(null);
	function showLightHint(event: Event, id: LightId) {
		const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
		hoveredLight = { id, top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) };
	}

	async function fetchServerHealthStatus() {
		try {
			const response = await fetch('/backend/status');
			if (!response.ok) {
				serverConnectionStatus = 'unknown';
				serverHealthError = `HTTP ${response.status} ${response.statusText}`;
				return;
			}
			const data = await response.json();
			const opeySnapshot = data.services?.['Opey (server)'];
			if (opeySnapshot) {
				serverConnectionStatus = opeySnapshot.status;
				serverHealthError =
					opeySnapshot.status === 'healthy'
						? null
						: (opeySnapshot.detail || opeySnapshot.error || `status: ${opeySnapshot.status}`);
			} else {
				serverConnectionStatus = 'unknown';
				serverHealthError = "No 'Opey (server)' entry in /backend/status response";
			}
		} catch (error) {
			logger.error('Failed to fetch server health status:', error);
			serverConnectionStatus = 'unknown';
			serverHealthError = error instanceof Error ? error.message : String(error);
		}
	}

	async function fetchBrowserHealthStatus() {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort('timeout'), 5000);
		try {
			const res = await fetch(`${opeyProxyBase}/status`, {
				headers: { Accept: 'application/json' },
				signal: controller.signal,
			});
			browserConnectionStatus = res.ok ? 'healthy' : 'unhealthy';
			browserHealthError = res.ok ? null : `HTTP ${res.status} ${res.statusText}`;
			if (res.ok) {
				try {
					const data = await res.json();
					opeyServiceStatus = data?.components ? data : null;
					const mode = data?.components?.mcp?.obp_mcp_outbound_auth_via;
					obpMcpAuthMode = typeof mode === 'string' ? mode : null;
				} catch {
					opeyServiceStatus = null;
					obpMcpAuthMode = null;
				}
			} else {
				opeyServiceStatus = null;
			}
		} catch (error) {
			logger.error('Failed to fetch browser-side Opey status:', error);
			browserConnectionStatus = 'unhealthy';
			opeyServiceStatus = null;
			browserHealthError = error instanceof Error ? error.message : String(error);
		} finally {
			clearTimeout(timeoutId);
		}
	}

	async function fetchHealthStatus() {
		await Promise.all([fetchServerHealthStatus(), fetchBrowserHealthStatus()]);
	}

	let splashScreenDisplay = $derived.by(() => {
		return splash && chat.messages.length === 0;
	});

	// Check if any message is currently streaming or loading (waiting for response)
	let isCurrentlyStreaming = $derived.by(() => {
		return chat.messages.some((msg) => msg.isStreaming || msg.isLoading);
	});

	// Auto-scroll management
	let messagesContainer: HTMLElement | null = $state(null);
	let userHasScrolledUp = $state(false);
	let isAutoScrollEnabled = $state(true);

	let isProgrammaticScroll = false;

	function scrollToBottom() {
		if (messagesContainer && isAutoScrollEnabled) {
			isProgrammaticScroll = true;
			messagesContainer.scrollTop = messagesContainer.scrollHeight;
		}
	}

	function handleScroll(event: Event) {
		// Ignore scroll events fired by scrollToBottom() itself
		if (isProgrammaticScroll) {
			isProgrammaticScroll = false;
			return;
		}

		if (!messagesContainer) return;

		const element = event.target as HTMLElement;
		const isAtBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 10;

		if (isAtBottom) {
			userHasScrolledUp = false;
			isAutoScrollEnabled = true;
		} else {
			userHasScrolledUp = true;
			isAutoScrollEnabled = false;
		}
	}

	async function getMermaidDiagram() {
		try {
			const response = await fetch(`${opeyProxyBase}/mermaid_diagram`, {
				method: 'GET',
				credentials: 'include'
			});

			if (!response.ok) {
				throw new Error(`Failed to fetch diagram: ${response.statusText}`);
			}

			const blob = await response.blob();
			return URL.createObjectURL(blob); // Returns a blob URL you can use in <img src={...}>
		} catch (error) {
			logger.error('Failed to get Mermaid diagram:', error);
			throw error;
		}
	}

	let diagramUrl = $state<string | null>(null);
	let isLoadingDiagram = $state(false);
	let diagramError = $state<string | null>(null);

	async function loadDiagram() {
		if (diagramUrl || isLoadingDiagram) return; // Already loaded or loading

		isLoadingDiagram = true;
		diagramError = null;
		try {
			diagramUrl = await getMermaidDiagram();
		} catch (error) {
			logger.error('Failed to load diagram:', error);
			diagramError = error instanceof Error ? error.message : 'Failed to load diagram';
		} finally {
			isLoadingDiagram = false;
		}
	}

	/** Puts back the conversation saved under options.rememberAs, if there is one. Returns whether it did. */
	function restoreConversation(): boolean {
		if (!options.rememberAs) return false;
		try {
			const saved = JSON.parse(sessionStorage.getItem(options.rememberAs) ?? 'null');
			if (!saved?.threadId || !Array.isArray(saved.messages) || saved.messages.length === 0) return false;
			chatState.restore(saved.threadId, saved.messages);
			return true;
		} catch {
			return false;
		}
	}

	/** Saves the conversation under options.rememberAs once no reply is coming in, so it survives a page reload. */
	function rememberConversation(c: ChatStateSnapshot) {
		if (!options.rememberAs || c.messages.some((m) => m.isStreaming || m.isLoading)) return;
		try {
			if (c.messages.length === 0) sessionStorage.removeItem(options.rememberAs);
			else sessionStorage.setItem(options.rememberAs, JSON.stringify({ threadId: c.threadId, messages: c.messages }));
		} catch {
			// The tab's storage is full or switched off: the conversation still works, it just won't survive a reload.
		}
	}

	// Clean up blob URL and health check interval when component is destroyed
	onDestroy(() => {
		if (diagramUrl) {
			URL.revokeObjectURL(diagramUrl);
		}
		if (healthCheckInterval) {
			clearInterval(healthCheckInterval);
		}
		unsubscribeSession?.();
		unsubscribeChat?.();
	});

	// Watch for message changes and auto-scroll
	$effect(() => {
		// Trigger on messages change (tokens, tool cards, consent cards, new messages)
		chat.messages;

		if (isAutoScrollEnabled) {
			// Use requestAnimationFrame to ensure DOM has updated
			requestAnimationFrame(() => {
				scrollToBottom();
			});
		}
	});

	onMount(async () => {
		logger.debug('OpeyChat component mounted with options:', options);
		unsubscribeSession = sessionState.subscribe((s) => (session = s));
		const restored = restoreConversation();
		unsubscribeChat = chatState.subscribe((c) => {
			chat = c;
			rememberConversation(c);
			onMessageCount?.(c.messages.length);
		});

		if (options.initialAssistantMessage && !restored) {
			chatState.addMessage({
				id: crypto.randomUUID(),
				role: 'assistant',
				message: options.initialAssistantMessage,
				timestamp: new Date()
			});
		}

		// Can set retry parameters here if desired
		// e.g. await initializeOpeySessionWithRetry(5, 2000);
		// would try 5 times with a base delay of 2 seconds
		await initializeOpeySessionWithRetry();

		// Auto-send initial user message if provided and session is ready
		if (options.initialUserMessage && session.status === 'ready') {
			await sendMessage(options.initialUserMessage);
		}

		// Start polling for health status if connection pips are enabled
		if (options.displayConnectionPips) {
			// Fetch immediately
			await fetchHealthStatus();
			// Then poll every 30 seconds
			healthCheckInterval = setInterval(fetchHealthStatus, 30000);
		}
	});

	// The four status lights; see $shared/opey/statusLights for what each colour means.
	let serverLight: Light = $derived(connectionLight(serverConnectionStatus));
	let browserLight: Light = $derived(connectionLight(browserConnectionStatus));
	let opeyServicesLight: Light = $derived(servicesLight(opeyServiceStatus));
	// The AI model Opey uses, shown beside the lights, so it is always clear which model answers
	let opeyModel = $derived(modelInUse(opeyServiceStatus));
	let sessionInput = $derived({ status: session.status, isAuthenticated: session.isAuthenticated, userAuthenticated });
	let opeySessionLight: Light = $derived(sessionLight(sessionInput));
	// The words shown when hovering over each light.
	let lightHints: Record<LightId, string> = $derived({
		server: serverHint(serverLight, serverHealthError),
		browser: browserHint(browserLight, browserHealthError),
		services: servicesHint(opeyServiceStatus),
		auth: sessionHint(sessionInput, session.error)
	});

	async function sendMessage(text: string) {
		if (!text.trim()) return;
		await chatController.send(text);
	}

	/**
	 * Lets the hosting page send a user message into this chat, for example a
	 * "fix these compile errors" request built from a form. Returns false when the
	 * chat is busy streaming, so the caller can tell the user to wait.
	 */
	export async function sendUserMessage(text: string): Promise<boolean> {
		if (!text.trim() || isCurrentlyStreaming) return false;
		isAutoScrollEnabled = true;
		userHasScrolledUp = false;
		await sendMessage(text);
		return true;
	}

	function handleSendMessage(text: string) {
		if (!text.trim()) return;

		// Prevent sending while streaming - user must explicitly stop first
		if (isCurrentlyStreaming) return;

		// Re-enable auto-scroll when user sends a message
		isAutoScrollEnabled = true;
		userHasScrolledUp = false;

		sendMessage(text);
		messageInput = '';
	}

	function handleKeyPress(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault(); // Prevent newline
			// Don't send if currently streaming
			if (!isCurrentlyStreaming) {
				handleSendMessage(messageInput);
			}
		}
	}

	async function handleStopStreaming() {
		logger.debug('User requested to stop streaming');
		await chatController.stop();
	}

	async function initializeOpeySession() {
		await sessionController.init();
	}

	// Retry with backoff lives in the controller: a logged-out visitor makes no request, and a
	// refusal such as 401 is reported once with its cause instead of being retried.
	async function initializeOpeySessionWithRetry(maxRetries = 3, baseDelay = 1000) {
		await sessionController.initWithRetry({ userAuthenticated, maxRetries, baseDelay });
	}

	/**
	 * Connect to banking data (upgrade from anonymous to authenticated)
	 */
	async function upgradeSession() {
		if (!userAuthenticated) {
			window.location.href = '/login';
			return;
		}

		// Re-initialize session - this time with authentication
		await initializeOpeySession();
	}

	let messageInput = $state('');

	function autoResize(event: Event) {
		const textarea = event.target as HTMLTextAreaElement;
		// Reset height to auto to get the correct scrollHeight
		textarea.style.height = 'auto';
		// Set height to scrollHeight, but respect max-height
		textarea.style.height = `${textarea.scrollHeight}px`;
	}

	async function handleApprove(toolCallId: string, approvalLevel?: string) {
		await chatController.approveToolCall(toolCallId, approvalLevel);
	}

	async function handleDeny(toolCallId: string) {
		await chatController.denyToolCall(toolCallId);
	}

	async function handleConsent(toolCallId: string, consentJwt: string) {
		await chatController.grantConsent(toolCallId, consentJwt);
		const summary = summariseConsentJwt(consentJwt);
		if (summary) {
			// Keep a previously resolved reference id when the same consent is reused.
			const previous = grantedConsents.find((c) => c.id === summary.id);
			grantedConsents = addGrantedConsent(grantedConsents, {
				...summary,
				referenceId: previous?.referenceId
			});
			if (!previous?.referenceId && !options.consentsPageHref) void resolveConsentReferenceId(summary.id);
		}
	}

	async function handleConsentDeny(toolCallId: string, reason?: string) {
		await chatController.denyConsent(toolCallId, reason);
	}

	async function handleBatchApprovalSubmit(
		decisions: Map<string, { approved: boolean; level: string }>
	) {
		await chatController.submitBatchApproval(decisions);
	}

	async function handleRegenerate(messageId: string) {
		logger.debug(`Regenerating from message: ${messageId}`);
		// Re-enable auto-scroll when regenerating
		isAutoScrollEnabled = true;
		userHasScrolledUp = false;
		await chatController.regenerate(messageId);
	}

	async function handleRetry() {
		logger.debug('Retrying last message');
		// Find the last user message to regenerate from
		const lastUserMessage = [...chat.messages].reverse().find((m) => m.role === 'user');
		if (lastUserMessage && !lastUserMessage.isPending && !lastUserMessage.id.startsWith('temp-')) {
			isAutoScrollEnabled = true;
			userHasScrolledUp = false;
			await chatController.regenerate(lastUserMessage.id);
		}
	}


	// TEMPORARY: Test function to manually trigger a single approval message
	function addTestApprovalMessage() {
		chatState.addApprovalRequest(
			'test-tool-call-123',
			'test_api_call',
			{ endpoint: '/accounts', method: 'POST' },
			'Test approval request - checking dropdown functionality',
			{
				riskLevel: 'medium',
				affectedResources: ['Account 123', 'Transaction ABC'],
				reversible: true,
				estimatedImpact: 'This will modify 2 resources in the test environment',
				similarOperationsCount: 5,
				availableApprovalLevels: ['once', 'session', 'user'],
				defaultApprovalLevel: 'once'
			}
		);
	}

	// TEMPORARY: Test function to manually trigger batch approval (3 tools)
	function addTestBatchApprovalMessage() {
		chatState.addBatchApprovalRequest([
			{
				toolCallId: 'batch-test-1',
				toolName: 'obp_requests',
				toolInput: { endpoint: '/obp/v5.1.0/banks/gh.29.uk/accounts', method: 'POST' },
				message: 'Create a new bank account',
				riskLevel: 'moderate',
				affectedResources: ['Bank gh.29.uk'],
				reversible: false,
				estimatedImpact: 'This will create a new account in the production database',
				similarOperationsCount: 3,
				availableApprovalLevels: ['once', 'session'],
				defaultApprovalLevel: 'once'
			},
			{
				toolCallId: 'batch-test-2',
				toolName: 'obp_requests',
				toolInput: { endpoint: '/obp/v5.1.0/accounts/123', method: 'DELETE' },
				message: 'Delete an existing account',
				riskLevel: 'dangerous',
				affectedResources: ['Account 123', 'Associated Transactions'],
				reversible: false,
				estimatedImpact: 'This will permanently delete account 123 and all associated data',
				similarOperationsCount: 0,
				availableApprovalLevels: ['once'],
				defaultApprovalLevel: 'once'
			},
			{
				toolCallId: 'batch-test-3',
				toolName: 'obp_requests',
				toolInput: { endpoint: '/obp/v5.1.0/accounts', method: 'GET' },
				message: 'Retrieve account list',
				riskLevel: 'low',
				affectedResources: [],
				reversible: true,
				estimatedImpact: 'Read-only operation, no data will be modified',
				similarOperationsCount: 15,
				availableApprovalLevels: ['once', 'session', 'user'],
				defaultApprovalLevel: 'session'
			}
		]);
	}

	/**
	 * Dev helper: simulate a client_tool_call from Opey without a live backend.
	 * Runs the page's registered handler and records the outcome locally, but
	 * does NOT post a result upstream (there is no interrupt to resume).
	 * Usage from the browser console:
	 *   addTestClientToolCall({ fields: { summary: 'Hello' } })
	 */
	async function addTestClientToolCall(toolInput: Record<string, any> = { fields: {} }) {
		const toolCallId = `client-test-${Date.now()}`;
		const handler = clientTools?.['set_form_fields'];
		chatState.addToolMessage({
			id: toolCallId,
			role: 'tool',
			message: '',
			timestamp: new Date(),
			toolName: 'set_form_fields',
			toolCallId,
			toolInput,
			clientExecuted: true
		});
		if (!handler) {
			chatState.updateToolMessage(toolCallId, {
				clientResult: { status: 'error', error: 'No set_form_fields handler on this page' }
			});
			return;
		}
		try {
			const result = ((await handler(toolInput)) ?? {}) as Record<string, unknown>;
			chatState.updateToolMessage(toolCallId, { clientResult: { status: 'applied', ...result } });
		} catch (e) {
			chatState.updateToolMessage(toolCallId, {
				clientResult: { status: 'error', error: e instanceof Error ? e.message : String(e) }
			});
		}
	}

	// TEMPORARY: Expose test functions globally for debugging
	if (typeof window !== 'undefined') {
		(window as any).addTestApprovalMessage = addTestApprovalMessage;
		(window as any).addTestBatchApprovalMessage = addTestBatchApprovalMessage;
		(window as any).addTestClientToolCall = addTestClientToolCall;
	}
</script>

{#snippet header()}
	{#if options.displayHeader}
		<header
			class="align-center flex flex-shrink-0 justify-between ui-panel {options.bodyClasses ||
				''}"
		>
			<img src="/images/opey-logo-inv.png" alt="Opey Logo" class="mx-2 my-auto h-10 w-auto" />
			<h1 class="p-2 h4">{m.opey_chat_title()}</h1>
			<!-- TEMPORARY: Test buttons for approval system -->
			<div class="mx-2 flex gap-2">
				<button class="variant-filled-warning btn btn-sm" onclick={addTestApprovalMessage}>
					Test Single
				</button>
				<button class="variant-filled-error btn btn-sm" onclick={addTestBatchApprovalMessage}>
					Test Batch
				</button>
			</div>
		</header>
	{/if}
{/snippet}

{#snippet toolOutput(message: ToolMessage)}
	{#if message.status === 'error'}
		<ToolError {message} />
	{:else if message.toolName === 'obp_requests'}
		<ObpApiResponse {message} />
	{:else}
		<DefaultToolResponse {message} />
	{/if}
{/snippet}

{#snippet body()}
	<article
		bind:this={messagesContainer}
		onscroll={handleScroll}
		class="h-full w-full overflow-y-auto overflow-x-hidden py-4 {options.bodyClasses || ''}"
	>
		<div class="space-y-4 min-w-0">
			{#each chatRows as row (row.message.id)}
				{@const message = row.message}
				<ChatMessage
					{message}
					previousMessageRole={row.previousMessageRole}
					foldedTools={row.foldedTools}
					onUnfoldTool={handleUnfoldTool}
					startExpanded={message.role === 'tool' && reopenedToolCallIds.has((message as ToolMessage).toolCallId)}
					onToolExpandedChange={handleToolExpandedChange}
					userName={options.currentlyActiveUserName}
					onApprove={handleApprove}
					onDeny={handleDeny}
					onBatchSubmit={handleBatchApprovalSubmit}
					onRegenerate={handleRegenerate}
					onRetry={handleRetry}
					batchApprovalGroup={pendingApprovalTools.length > 1 ? pendingApprovalTools : undefined}
					onConsent={handleConsent}
					onConsentDeny={handleConsentDeny}
				/>
			{/each}
		</div>
	</article>
{/snippet}

{#snippet suggestedQuestions()}
	{#if options.suggestedQuestions.length > 0 && chat.messages.length <= 1}
		<div class="flex flex-wrap justify-center gap-2 p-4">
			{#each options.suggestedQuestions as question}
				<button
					class="text-s btn flex items-center rounded-lg border border-solid px-3 ui-tone-info"
					onclick={() => handleSendMessage(question.questionString)}
					disabled={session?.status !== 'ready' || !userAuthenticated}
				>
					{#if question.icon}
						<question.icon />
					{/if}
					{question.pillTitle}
				</button>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet tokenIndicator()}
	{#if chat.tokenUsage}
		{@const inp = chat.tokenUsage.inputTokens}
		{@const colorClass =
			inp > 190000
				? 'ui-text-error'
				: inp > 160000
					? 'ui-text-warning'
					: 'ui-muted'}
		<div class="mt-1 text-center text-xs {colorClass}" data-testid="opey-token-usage">
			Context: {Math.round(inp / 1000)}K / 200K tokens
			<span class="ui-muted">· {chat.tokenUsage.outputTokens} out</span>
		</div>
	{/if}
{/snippet}

{#snippet consentIndicator()}
	{#if currentConsent && options.consentsPageHref}
		<div class="mt-1 flex justify-end text-xs ui-muted">
			<a
				href={options.consentsPageHref}
				target={options.consentsPageHref.startsWith('http') ? '_blank' : undefined}
				rel={options.consentsPageHref.startsWith('http') ? 'noopener' : undefined}
				class="flex items-center gap-1 rounded px-1 underline"
				data-testid="opey-consents-link"
			>
				<ShieldCheck class="h-3.5 w-3.5" aria-hidden="true" />
				<span>{m.opey_consents()}</span>
			</a>
		</div>
	{:else if currentConsent}
		<div class="relative mt-1 flex justify-end text-xs ui-muted">
			<button
				type="button"
				class="flex items-center gap-1 rounded px-1"
				onclick={() => (consentIndicatorOpen = !consentIndicatorOpen)}
				aria-expanded={consentIndicatorOpen}
				aria-label="Consent Opey is currently using — click for details"
				data-testid="opey-consent-indicator"
			>
				<ShieldCheck class="h-3.5 w-3.5" aria-hidden="true" />
				<span>consent</span>
				<code class="font-mono" data-testid="opey-consent-indicator-id"
					>{currentConsent.referenceId ?? 'resolving…'}</code
				>
			</button>
			{#if consentIndicatorOpen}
				<div
					class="absolute end-0 bottom-full z-20 mb-1 w-80 max-w-[90vw] rounded-md border p-3 text-start shadow-lg ui-card ui-border"
					data-testid="opey-consent-indicator-popover"
				>
					<p class="mb-2 font-semibold ui-text">Consent Opey is using now</p>
					<div class="space-y-0.5" data-testid="opey-consent-row">
						<div>
							<span class="opacity-70">consent_reference_id</span>
							{#if currentConsent.referenceId && options.consentMetricsHref}
								<a
									href={`${options.consentMetricsHref}?consent_reference_id=${encodeURIComponent(currentConsent.referenceId)}`}
									class="hover:underline ui-link"
									><code class="font-mono">{currentConsent.referenceId}</code></a
								>
							{:else}
								<code class="font-mono">{currentConsent.referenceId ?? 'resolving…'}</code>
							{/if}
						</div>
						{#each currentConsent.entitlements as e (`${e.role_name}|${e.bank_id}`)}
							<div>
								<code class="font-mono">{e.role_name}</code>
								{#if e.bank_id}<span class="opacity-70">at bank</span> <code class="font-mono">{e.bank_id}</code>{:else}<span class="opacity-70">(system-wide)</span>{/if}
							</div>
						{/each}
						{#each currentConsent.views as v (`${v.bank_id}|${v.account_id}|${v.view_id}`)}
							<div>
								<span class="opacity-70">view</span> <code class="font-mono">{v.view_id}</code>
								<span class="opacity-70">on</span> <code class="font-mono">{v.bank_id}/{v.account_id}</code>
							</div>
						{/each}
						<div class="opacity-70">expires {formatConsentExpiry(currentConsent.expiresAt)}</div>
					</div>
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet pip(id: LightId, label: string, light: Light, href: string | null)}
	<!-- The one place with a mouse-over: the light's state, in words (see hoveredLight). -->
	<div
		class="relative"
		role="presentation"
		onpointerenter={(e) => showLightHint(e, id)}
		onpointerleave={() => (hoveredLight = null)}
		onfocusin={(e) => showLightHint(e, id)}
		onfocusout={() => (hoveredLight = null)}
	>
		{#if href}
			<a
				{href}
				target={href.startsWith('http') ? '_blank' : undefined}
				rel={href.startsWith('http') ? 'noopener' : undefined}
				class="block h-1.5 w-1.5 rounded-full {LIGHT_CLASS[light]}"
				data-testid="opey-pip-{id}"
				data-light={light}
				aria-label="{label}: {lightHints[id]}"
			></a>
		{:else}
			<span class="block h-1.5 w-1.5 rounded-full {LIGHT_CLASS[light]}" data-testid="opey-pip-{id}" data-light={light} role="img" aria-label="{label}: {lightHints[id]}"></span>
		{/if}
	</div>
{/snippet}

{#snippet statusPips(session: SessionSnapshot, consentInfo?: OBPConsentInfo)}
	{#if options.displayConnectionPips}
		<div class="flex flex-row items-center gap-1" data-testid="opey-status-lights">
			{@render pip('server', "This website's server → Opey", serverLight, statusLinks.status)}
			{@render pip('browser', 'Your browser → this website → Opey', browserLight, statusLinks.status)}
			{@render pip('services', "Opey's services", opeyServicesLight, statusLinks.status)}
			{@render pip('auth', 'Opey session', opeySessionLight, userAuthenticated ? statusLinks.consents : statusLinks.status)}
			{#if obpMcpAuthMode}
				<span class="ms-1 rounded-full px-2 py-0.5 text-[10px] font-mono uppercase tracking-wide ui-tone-info" data-testid="obp-mcp-auth-mode">{obpMcpAuthMode}</span>
			{/if}
			{#if opeyModel}
				<span
					class="ms-1 rounded-full px-2 py-0.5 text-[10px] font-mono tracking-wide {opeyModel.fallback ? 'ui-tone-warning' : 'ui-tone-info'}"
					data-testid="opey-model"
					data-fallback={opeyModel.fallback}>{opeyModel.model}</span
				>
			{/if}
		</div>
		{#if hoveredLight}
			<Portal>
				<span
					class="pointer-events-none fixed z-[1000] w-72 max-w-[calc(100vw-1rem)] rounded-md px-2.5 py-1.5 text-xs shadow-lg ui-panel ui-muted"
					style="top: {hoveredLight.top}px; right: {hoveredLight.right}px"
					data-testid="opey-light-hint"
					aria-hidden="true">{lightHints[hoveredLight.id]}</span
				>
			</Portal>
		{/if}
	{/if}
{/snippet}

{#snippet inputField(avatarInRow: boolean)}
	<!-- Opey avatar to the left of the input - clickable easter egg! On the splash screen it hangs
	     outside the narrow input; in the chat it sits in the row so a nav bar on the left cannot cover it. -->
	<Dialog onOpenChange={(details) => { if (details.open) loadDiagram(); }}>
		<Dialog.Trigger
			class="{avatarInRow ? 'flex-shrink-0' : 'absolute -start-16 top-1/2 -translate-y-1/2'} size-12 cursor-pointer rounded-full drop-shadow-[-7px_7px_10px_var(--color-secondary-500)] transition-transform hover:scale-110"
			title={m.opey_avatar_title()}
			aria-label={m.opey_avatar_label()}
		>
			<img
				src="/images/opey_avatar.png"
				alt="Opey Avatar"
				class="h-full w-full rounded-full"
			/>
		</Dialog.Trigger>
			<Portal>
				<Dialog.Backdrop class="fixed inset-0 z-50 ui-card" />
				<Dialog.Positioner class="fixed inset-0 z-50 flex items-center justify-center p-4">
					<Dialog.Content class="card w-full max-w-4xl space-y-4 p-6 shadow-xl ui-panel">
						<header class="flex items-center justify-between">
							<Dialog.Title class="text-2xl font-bold">{m.opey_diagram_title()}</Dialog.Title>
							<Dialog.CloseTrigger class="btn-icon preset-tonal">✕</Dialog.CloseTrigger>
						</header>
						<Dialog.Description class="text-sm opacity-75">
							{m.opey_diagram_description()}
						</Dialog.Description>

						<div class="flex min-h-64 items-center justify-center">
							{#if isLoadingDiagram}
								<div class="flex flex-col items-center gap-4">
									<div class="h-12 w-12 animate-spin rounded-full border-b-2 border-current ui-text-brand"></div>
									<p class="text-sm opacity-75">{m.opey_diagram_loading()}</p>
								</div>
							{:else if diagramError}
								<div class="space-y-2 text-center">
									<p class="ui-text-error">{m.opey_diagram_failed()}</p>
									<p class="text-sm opacity-75">{diagramError}</p>
								</div>
							{:else if diagramUrl}
								<img
									src={diagramUrl}
									alt="Opey System Architecture Diagram"
									class="h-auto w-full rounded-container"
								/>
							{/if}
						</div>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog>

		<!-- Unified input container with textarea and controls -->
		<div class="relative w-full rounded-lg p-4 ui-tone-info">
		<!-- Text area with auto-resize -->
		<textarea
			bind:value={messageInput}
			placeholder={!userAuthenticated
				? m.opey_placeholder_login()
				: options.inputPlaceholder
					? options.inputPlaceholder
					: chat.messages.length === 0
					? m.opey_placeholder_first()
					: m.opey_placeholder()}
			class="w-full resize-none border-none bg-transparent p-0.5 outline-none shadow-none focus:outline-none focus:shadow-none focus:ring-0 focus-visible:outline-none max-h-40 overflow-y-auto"
			style="min-height: 2.5rem;"
			disabled={session?.status !== 'ready' || !userAuthenticated}
			onkeydown={handleKeyPress}
			oninput={autoResize}
			rows="1"
		></textarea>

		<!-- Controls row - always visible at the bottom of the container -->
		<div class="flex w-full items-end justify-between pt-1">
			<div class="flex items-end gap-2">
                {@render statusPips(session, options.currentConsentInfo)}
            </div>

			<div class="flex justify-end items-end">
				{#if isCurrentlyStreaming}
					<button class="btn btn-sm" onclick={handleStopStreaming} title={m.opey_stop()}>
						<StopCircle class="h-6 w-6" />
					</button>
				{:else}
					<button
						class="btn btn-primary btn-sm self-end !p-0"
						disabled={session?.status !== 'ready' || !messageInput.trim()}
						onclick={() => handleSendMessage(messageInput)}
					>
						<CircleArrowUp class="h-6 w-6" />
					</button>
				{/if}

			</div>
		</div>
		</div>
{/snippet}

<div class="flex h-full w-full flex-col">
	<!-- Header -->

	{#if !splashScreenDisplay && options.displayHeader}
		<div class="flex-shrink-0 {options.headerClasses || ''}">
			{@render header()}
		</div>
	{/if}

	<div class="flex min-h-0 flex-1 flex-col">
		{#if splashScreenDisplay && splash}
			<!-- Splash layout: centered content with input directly below -->
			<div class="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center space-y-6">
				{@render splash()}

				<div class="relative w-2/3 {options.footerClasses || ''} mb-0">
					{@render inputField(false)}
				</div>

				{@render tokenIndicator()}
				{@render suggestedQuestions()}
				{@render belowSuggestions?.()}
			</div>
		{:else}
			<!--Main Chat Layout: messages fill space, input at bottom-->
			<div class="relative min-h-0 min-w-0 flex-1 overflow-hidden px-4">
				{@render body()}
			</div>

			{@render suggestedQuestions()}

			<div class="flex-shrink-0 px-4 pb-2 {options.footerClasses || ''}">
				{#if options.entitlementsUrl !== ''}
					<NewEntitlementsNotice
						entitlementsUrl={options.entitlementsUrl}
						refreshTrigger={completedToolCallCount}
						enabled={userAuthenticated}
						consents={grantedConsents}
						consentMetricsHref={options.consentMetricsHref}
					/>
				{/if}
				<div class="relative flex items-center justify-center gap-4">
					{@render inputField(true)}
				</div>
				{#if chat.conversationRecord}
					<p class="mt-1 text-[11px] ui-muted" data-testid="conversation-record-status">
						{#if chat.conversationRecord.status === 'saved'}
							{m.opey_record_saved()}
						{:else if chat.conversationRecord.status === 'unavailable'}
							{m.opey_record_unavailable({ entityName: chat.conversationRecord.entityName })}
						{:else}
							{m.opey_record_failed({ detail: chat.conversationRecord.detail ?? '' })}
						{/if}
					</p>
				{/if}
				{@render tokenIndicator()}
				{@render consentIndicator()}
			</div>

			{@render belowSuggestions?.()}
		{/if}
	</div>
</div>
