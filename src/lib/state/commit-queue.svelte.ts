/**
 * Commit queue — debounced multi-file commit on the remote edit branch.
 *
 * Used by:
 *  - Kanban drag-and-drop: each status change enqueues a write; multiple
 *    drags within `KANBAN_DEBOUNCE_MS` coalesce into a single
 *    `commitBatch` call.
 *  - The editor "Save" action: a single issue save is one commit.
 *
 * Queue contents are not persisted — closing the tab drops pending writes.
 * This is intentional: the user can always re-open the editor and retry.
 *
 * Optimistic concurrency: every queued write carries the `expectedSha`
 * the app last read. If the provider rejects with a branch-tip conflict
 * (409/412 or fast-forward mismatch), the queue fetches the latest branch
 * tip and evaluates a rebase:
 *  - Clean rebase (remote only touched other files): retries `commitBatch`
 *    once against the new parent SHA transparently.
 *  - File-level conflict: surfaces structured `conflicts` so the user can
 *    resolve each file with Keep mine / Keep theirs.
 */

import { teamQueueProvider } from '../adapters/team';
import { resolveProvider, type ParsedRepo, type RemoteFileChange } from '../adapters/index.ts';
import { RemoteConflictError, RemoteFetchError } from '../adapters/errors.ts';
import { fetchSubtree } from '../adapters/remote.ts';
import {
	evaluateRebase,
	isBranchTipConflictError,
	type ConflictItem
} from '../services/conflict-resolver.ts';

const KANBAN_DEBOUNCE_MS = 2000;

export interface QueuedWrite {
	readonly path: string;
	/** Required for upserts; absent for deletes. */
	readonly content?: string;
	/** Optimistic-concurrency SHA captured at enqueue time (best-effort). */
	readonly expectedSha?: string | null;
	readonly delete?: boolean;
	/** Required for deletes; the file's blob SHA on the remote. */
	readonly previousSha?: string;
	readonly description: string;
}

export interface QueueState {
	readonly teamProject?: string;
	readonly providerId: string;
	readonly parsed: ParsedRepo;
	readonly editBranch: string;
	readonly author: { name: string; email: string };
	readonly pat: string;
	readonly parentSha: string;
}

export interface CommitQueueStore {
	readonly depth: number;
	readonly lastFlushAt: number | null;
	readonly lastError: Error | null;
	readonly flushing: boolean;
	readonly conflicts: readonly ConflictItem[];
	readonly lastAutoRebaseAt: number | null;
	/**
	 * Whether the queue is bound to an active remote session. Drives the
	 * `EditToolbar` provider / branch pills and gates `enqueue` / `flushNow`
	 * to no-ops when no session is bound.
	 */
	readonly active: boolean;
	start(state: QueueState): void;
	/**
	 * Update the session metadata (PAT / parent SHA / parsed URL / branch /
	 * author) without dropping pending writes. Used by `refreshRemote`
	 * after a successful re-fetch — the in-flight Kanban drags survive
	 * across a refresh, but they commit against the new parent SHA.
	 */
	setSession(state: QueueState): void;
	stop(): void;
	enqueue(write: QueuedWrite): void;
	flushNow(message: string): Promise<void>;
	resolveConflict(path: string, resolution: 'keep_mine' | 'keep_theirs'): Promise<void>;
	resolveAllConflicts(resolution: 'keep_mine' | 'keep_theirs'): Promise<void>;
	clear(): void;
	pendingSnapshot(): readonly QueuedWrite[];
}

const RESOLVE_CONFLICT_MESSAGE = 'chore(quill.md): resolve sync conflict (keep local)';

export function createCommitQueueStore(): CommitQueueStore {
	let depth = $state(0);
	let lastFlushAt = $state<number | null>(null);
	let lastError = $state<Error | null>(null);
	let flushing = $state(false);
	let conflicts = $state<readonly ConflictItem[]>([]);
	let lastAutoRebaseAt = $state<number | null>(null);

	const queue: QueuedWrite[] = [];
	let state: QueueState | null = null;
	let generation = 0;
	let debounceHandle: ReturnType<typeof setTimeout> | null = null;

	function bump(): void {
		depth = queue.length;
	}

	function start(s: QueueState): void {
		stop();
		state = s;
		queue.length = 0;
		bump();
		lastError = null;
		conflicts = [];
		lastAutoRebaseAt = null;
	}

	function setSession(s: QueueState): void {
		// Update the active session's metadata without dropping pending
		// writes. Used by `refreshRemote` after a successful re-fetch —
		// the queue's `pendingSnapshot` survives across the refresh, and
		// the next `flushNow` builds on top of the new parent SHA.
		state = s.teamProject && state && queue.length ? { ...s, parentSha: state.parentSha } : s;
		lastError = null;
		conflicts = [];
	}

	function stop(): void {
		generation++;
		flushing = false;
		state = null;
		queue.length = 0;
		if (debounceHandle !== null) {
			clearTimeout(debounceHandle);
			debounceHandle = null;
		}
		bump();
		lastError = null;
		conflicts = [];
		lastAutoRebaseAt = null;
	}

	function enqueue(write: QueuedWrite): void {
		if (!state) return;
		// Coalesce: if the same path is already queued, replace the content
		// rather than appending, while preserving the original base `expectedSha`
		// captured before any uncommitted local writes on that path.
		const existingIdx = queue.findIndex((q) => q.path === write.path);
		if (existingIdx >= 0) {
			const existing = queue[existingIdx]!;
			queue.splice(existingIdx, 1, {
				...write,
				expectedSha: existing.expectedSha,
				...(write.delete && existing.expectedSha !== undefined
					? { previousSha: existing.previousSha ?? existing.expectedSha ?? '' }
					: {})
			});
		} else {
			queue.push(write);
		}
		bump();
		if (debounceHandle !== null) clearTimeout(debounceHandle);
		debounceHandle = setTimeout(() => {
			debounceHandle = null;
			void flushNow(buildAutoMessage(queue));
		}, KANBAN_DEBOUNCE_MS);
	}

	function buildChanges(snapshot: readonly QueuedWrite[]): RemoteFileChange[] {
		return snapshot.map((q) => {
			if (q.delete) {
				return {
					action: 'delete' as const,
					path: q.path,
					previousSha: q.previousSha ?? q.expectedSha ?? ''
				};
			}
			return {
				action: 'upsert' as const,
				path: q.path,
				content: q.content ?? ''
			};
		});
	}

	function completeFlush(
		snapshot: readonly QueuedWrite[],
		session: QueueState,
		commitSha: string
	): void {
		for (const item of snapshot) {
			const idx = queue.indexOf(item);
			if (idx >= 0) queue.splice(idx, 1);
		}
		state = { ...session, parentSha: commitSha };
		lastFlushAt = Date.now();
		lastError = null;
		conflicts = [];
	}

	async function flushNow(message: string): Promise<void> {
		if (!state) return;
		if (flushing) return;
		if (queue.length === 0) return;
		const snapshot = queue.slice();
		const s = state;
		const activeGeneration = generation;
		flushing = true;
		const changes = buildChanges(snapshot);
		let provider: ReturnType<typeof teamQueueProvider> | null = null;
		try {
			provider = s.teamProject
				? teamQueueProvider(s.teamProject)
				: // eslint-disable-next-line svelte/prefer-svelte-reactivity
					resolveProvider(new URL(s.parsed.canonicalUrl), s.providerId);
			const result = await provider.commitBatch({
				parsed: s.parsed,
				branch: s.editBranch,
				parentSha: s.parentSha,
				changes,
				message,
				author: s.author,
				pat: s.pat
			});

			// Successful commit: drop the flushed items from the queue and
			// refresh the parent SHA so the next flush builds on top.
			if (generation !== activeGeneration) return;
			completeFlush(snapshot, s, result.commitSha);
		} catch (err) {
			if (generation !== activeGeneration) return;
			const wrapped =
				err instanceof Error ? err : new RemoteFetchError(`Commit failed: ${String(err)}`);

			if (provider && isBranchTipConflictError(wrapped)) {
				try {
					const latestTip = await provider.getBranch(s.parsed, s.editBranch, s.pat);
					if (!latestTip) {
						throw new RemoteConflictError(
							snapshot[0]?.path ?? '',
							snapshot[0]?.expectedSha ?? undefined,
							wrapped
						);
					}
					const remoteFiles = await provider.fetchAll(s.parsed, latestTip, s.pat);
					if (generation !== activeGeneration) return;
					const evaluation = evaluateRebase(snapshot, remoteFiles, latestTip.sha);
					if (evaluation.kind === 'clean_rebase') {
						const rebasedSession: QueueState = { ...s, parentSha: evaluation.newParentSha };
						state = rebasedSession;
						const retryResult = await provider.commitBatch({
							parsed: rebasedSession.parsed,
							branch: rebasedSession.editBranch,
							parentSha: rebasedSession.parentSha,
							changes,
							message,
							author: rebasedSession.author,
							pat: rebasedSession.pat
						});
						if (generation !== activeGeneration) return;
						completeFlush(snapshot, rebasedSession, retryResult.commitSha);
						lastAutoRebaseAt = Date.now();
					} else {
						state = { ...s, parentSha: evaluation.newParentSha };
						conflicts = evaluation.conflicts;
						const firstConflict = evaluation.conflicts[0];
						lastError = new RemoteConflictError(
							firstConflict?.path ?? snapshot[0]?.path ?? '',
							firstConflict?.expectedSha ?? snapshot[0]?.expectedSha ?? undefined,
							wrapped
						);
					}
				} catch (rebaseErr) {
					if (generation !== activeGeneration) return;
					lastError =
						rebaseErr instanceof RemoteConflictError
							? rebaseErr
							: new RemoteConflictError(
									snapshot[0]?.path ?? '',
									snapshot[0]?.expectedSha ?? undefined,
									rebaseErr
								);
				}
			} else {
				// Non-conflict auth / network error — keep the queue intact so
				// the user can retry.
				lastError = wrapped;
			}
		} finally {
			if (generation === activeGeneration) {
				flushing = false;
				bump();
			}
		}
	}

	async function resolveConflict(
		path: string,
		resolution: 'keep_mine' | 'keep_theirs'
	): Promise<void> {
		const target = conflicts.find((c) => c.path === path);
		conflicts = conflicts.filter((c) => c.path !== path);

		if (resolution === 'keep_theirs') {
			const idx = queue.findIndex((q) => q.path === path);
			if (idx >= 0) queue.splice(idx, 1);
			bump();
			if (conflicts.length === 0) {
				lastError = null;
				if (queue.length > 0) {
					await flushNow(RESOLVE_CONFLICT_MESSAGE);
				}
			}
			return;
		}

		const idx = queue.findIndex((q) => q.path === path);
		if (idx >= 0) {
			const existing = queue[idx]!;
			queue.splice(idx, 1, {
				...existing,
				expectedSha: target ? (target.remoteSha ?? null) : existing.expectedSha,
				...(existing.delete && target?.remoteSha ? { previousSha: target.remoteSha } : {})
			});
		}
		bump();

		if (conflicts.length === 0) {
			lastError = null;
			await flushNow(RESOLVE_CONFLICT_MESSAGE);
		}
	}

	async function resolveAllConflicts(resolution: 'keep_mine' | 'keep_theirs'): Promise<void> {
		const pending = conflicts.slice();
		if (pending.length === 0) return;

		if (resolution === 'keep_theirs') {
			for (const item of pending) {
				const idx = queue.findIndex((q) => q.path === item.path);
				if (idx >= 0) queue.splice(idx, 1);
			}
			conflicts = [];
			lastError = null;
			bump();
			if (queue.length > 0) {
				await flushNow(RESOLVE_CONFLICT_MESSAGE);
			}
			return;
		}

		for (const item of pending) {
			const idx = queue.findIndex((q) => q.path === item.path);
			if (idx >= 0) {
				const existing = queue[idx]!;
				queue.splice(idx, 1, {
					...existing,
					expectedSha: item.remoteSha ?? null,
					...(existing.delete && item.remoteSha ? { previousSha: item.remoteSha } : {})
				});
			}
		}
		conflicts = [];
		lastError = null;
		bump();
		await flushNow(RESOLVE_CONFLICT_MESSAGE);
	}

	function clear(): void {
		queue.length = 0;
		if (debounceHandle !== null) {
			clearTimeout(debounceHandle);
			debounceHandle = null;
		}
		bump();
		lastError = null;
		conflicts = [];
	}

	function pendingSnapshot(): readonly QueuedWrite[] {
		return queue.slice();
	}

	return {
		get depth() {
			return depth;
		},
		get lastFlushAt() {
			return lastFlushAt;
		},
		get lastError() {
			return lastError;
		},
		get flushing() {
			return flushing;
		},
		get conflicts() {
			return conflicts;
		},
		get lastAutoRebaseAt() {
			return lastAutoRebaseAt;
		},
		get active() {
			return state !== null;
		},
		start,
		setSession,
		stop,
		enqueue,
		flushNow,
		resolveConflict,
		resolveAllConflicts,
		clear,
		pendingSnapshot
	};
}

function buildAutoMessage(items: readonly QueuedWrite[]): string {
	if (items.length === 1 && items[0]) return items[0].description;
	return `chore(quill.md): update ${items.length} files`;
}

export { KANBAN_DEBOUNCE_MS };
export type { ConflictItem };

// Re-export `fetchSubtree` for the rare case where the queue needs to
// refresh the parent SHA after a manual "Pull to refresh" action.
export { fetchSubtree };
