/**
 * Collaboration URL normalization & Hocuspocus connection probe.
 *
 * Used by SettingsPanel so users can explicitly verify that their configured
 * Hocuspocus server URL is reachable, TLS-valid, and accepts authentication
 * before (or after) saving `.quill.md/config.json`.
 */

import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';

export type NormalizedUrlResult =
	| { readonly ok: true; readonly url: string }
	| { readonly ok: false; readonly reason: 'empty' | 'invalid' };

export type CollabProbeResult =
	| {
			readonly status: 'connected';
			readonly url: string;
			readonly latencyMs: number;
	  }
	| {
			readonly status: 'auth_failed';
			readonly url: string;
			readonly latencyMs: number;
			readonly reason: string;
	  }
	| {
			readonly status: 'unreachable';
			readonly url: string;
			readonly latencyMs: number;
			readonly reason: string;
	  };

const PROBE_ROOM = '__quill_md_connection_probe__';

/**
 * Normalize a user-entered server URL into a valid `ws://` or `wss://` URL.
 *
 * - Strips leading/trailing whitespace.
 * - Upgrades `http://` -> `ws://`, `https://` -> `wss://`, bare hosts -> `wss://`.
 * - Enforces `wss://` for non-localhost hostnames (security mitigation against
 *   cleartext WebSockets on public domains).
 */
export function normalizeCollabUrl(raw: string): NormalizedUrlResult {
	let normalized = raw.trim();
	if (!normalized) {
		return { ok: false, reason: 'empty' };
	}

	// nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket
	const isWs = normalized.startsWith('ws://');
	const isWss = normalized.startsWith('wss://');

	if (!isWs && !isWss) {
		if (normalized.startsWith('http://')) {
			// nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket
			normalized = normalized.replace('http://', 'ws://');
		} else if (normalized.startsWith('https://')) {
			normalized = normalized.replace('https://', 'wss://');
		} else {
			normalized = `wss://${normalized}`;
		}
	}

	let parsed: URL;
	try {
		parsed = new URL(normalized);
	} catch {
		return { ok: false, reason: 'invalid' };
	}

	if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
		return { ok: false, reason: 'invalid' };
	}

	// Enforce wss:// on non-localhost public domains
	// nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket
	if (parsed.protocol === 'ws:') {
		const host = parsed.hostname.toLowerCase();
		const isLocal =
			host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
		if (!isLocal) {
			parsed.protocol = 'wss:';
		}
	}

	// Drop trailing slash if the user didn't supply a path (keeps URLs tidy)
	const cleanUrl =
		parsed.pathname === '/' && !parsed.search && !parsed.hash ? parsed.origin : parsed.toString();

	return { ok: true, url: cleanUrl };
}

/**
 * Probe a Hocuspocus server by performing a real WebSocket + Hocuspocus
 * handshake and tearing down the temporary provider immediately afterward.
 */
export async function testCollabConnection(
	rawUrl: string,
	token?: string,
	timeoutMs = 5000,
	roomName = PROBE_ROOM
): Promise<CollabProbeResult> {
	const norm = normalizeCollabUrl(rawUrl);
	if (!norm.ok) {
		return {
			status: 'unreachable',
			url: rawUrl.trim(),
			latencyMs: 0,
			reason: norm.reason
		};
	}

	const url = norm.url;
	const start = Date.now();
	const doc = new Y.Doc();

	return new Promise<CollabProbeResult>((resolve) => {
		let settled = false;
		let provider: HocuspocusProvider | null = null;

		const finish = (result: CollabProbeResult): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			try {
				provider?.destroy();
			} catch {
				// Ignore cleanup errors from failed connections.
			}
			try {
				doc.destroy();
			} catch {
				// Ignore cleanup errors.
			}
			resolve(result);
		};

		const timer = setTimeout(() => {
			finish({
				status: 'unreachable',
				url,
				latencyMs: Date.now() - start,
				reason: 'timeout'
			});
		}, timeoutMs);

		try {
			provider = new HocuspocusProvider({
				url,
				name: roomName,
				document: doc,
				token: token || undefined
			});

			provider.on('synced', () => {
				finish({
					status: 'connected',
					url,
					latencyMs: Date.now() - start
				});
			});

			provider.on('authenticationFailed', ({ reason }: { reason: string }) => {
				finish({
					status: 'auth_failed',
					url,
					latencyMs: Date.now() - start,
					reason: reason || 'Authentication failed'
				});
			});

			provider.on('close', ({ event }: { event: CloseEvent }) => {
				// Ignore normal closure triggered by our own finish() teardown.
				if (settled) return;
				finish({
					status: 'unreachable',
					url,
					latencyMs: Date.now() - start,
					reason: event?.reason || `WebSocket closed (${event?.code ?? 'error'})`
				});
			});
		} catch (cause) {
			finish({
				status: 'unreachable',
				url,
				latencyMs: Date.now() - start,
				reason: cause instanceof Error ? cause.message : String(cause)
			});
		}
	});
}
