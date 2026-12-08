/**
 * Optimistic concurrency & rebase conflict resolution helpers.
 *
 * Covers both Remote Edit Mode (branch tip mismatch -> auto-rebase evaluation
 * -> structured per-file conflict extraction) and Local Edit Mode (pre-write
 * disk integrity_hash check to prevent silent overwrites across tabs or
 * external editors).
 */

import {
	AdapterNotFoundError,
	RemoteConflictError,
	type ReadOnlyDirectoryAdapter,
	type RemoteFile
} from '../adapters/index.ts';
import type { QueuedWrite } from '../state/commit-queue.svelte.ts';
import { parseFrontmatter } from './frontmatter.ts';
import { computeIntegrityHash, stripIntegrityHashLine } from './integrity.ts';

/**
 * Thrown before a local disk write when the file on disk has a different
 * `integrity_hash` than the baseline captured when the issue was loaded.
 */
export class LocalConflictError extends Error {
	readonly path: string;
	readonly expectedHash: string;
	readonly actualHash: string;

	constructor(path: string, expectedHash: string, actualHash: string) {
		super(`Local file "${path}" changed on disk (expected ${expectedHash}, found ${actualHash}).`);
		this.name = 'LocalConflictError';
		this.path = path;
		this.expectedHash = expectedHash;
		this.actualHash = actualHash;
	}
}

/** A single file-level conflict surfaced during a remote rebase attempt. */
export interface ConflictItem {
	readonly path: string;
	readonly localContent: string;
	readonly remoteContent: string;
	readonly expectedSha?: string | null;
	readonly remoteSha?: string | null;
	readonly isDelete?: boolean;
}

/** Result of evaluating whether queued writes can cleanly rebase onto `newParentSha`. */
export type RebaseEvaluation =
	| { readonly kind: 'clean_rebase'; readonly newParentSha: string }
	| {
			readonly kind: 'file_conflict';
			readonly newParentSha: string;
			readonly conflicts: readonly ConflictItem[];
	  };

const BRANCH_TIP_CONFLICT_RE =
	/expectedheadoid|expected branch|non-fast-forward|not a fast[- ]forward|reference already exists|cannot lock ref|start_sha/i;

const INTEGRITY_HASH_LINE_RE = /^integrity_hash:\s*["']?([^"'\r\n]+?)["']?\s*$/m;

/**
 * Evaluate whether `queued` writes can be rebased cleanly onto `newParentSha`
 * given the latest `remoteFiles` snapshot at that tip.
 *
 * Rules per queued file:
 *  - If a non-empty `expectedSha` (or `previousSha` on a delete) is present:
 *      - Remote exists with a different `sha` -> conflict.
 *      - Remote was deleted while we were updating (non-delete) -> conflict.
 *  - If no `expectedSha` is present (newly created file) and remote also has
 *    a file at that exact path with different content -> conflict.
 *  - Otherwise the file does not conflict.
 */
export function evaluateRebase(
	queued: readonly QueuedWrite[],
	remoteFiles: readonly RemoteFile[],
	newParentSha: string
): RebaseEvaluation {
	const remoteByPath = new Map<string, RemoteFile>();
	for (const file of remoteFiles) {
		remoteByPath.set(file.path, file);
	}

	const conflicts: ConflictItem[] = [];

	for (const item of queued) {
		const remote = remoteByPath.get(item.path);
		const isDelete = item.delete === true;
		const localContent = item.content ?? '';
		const baselineSha =
			typeof item.expectedSha === 'string' && item.expectedSha.length > 0
				? item.expectedSha
				: isDelete && typeof item.previousSha === 'string' && item.previousSha.length > 0
					? item.previousSha
					: null;

		if (baselineSha !== null) {
			if (remote) {
				if (remote.sha !== baselineSha) {
					conflicts.push({
						path: item.path,
						localContent,
						remoteContent: remote.content,
						expectedSha: baselineSha,
						remoteSha: remote.sha,
						isDelete
					});
				}
			} else if (!isDelete) {
				// Remote deleted a file we are trying to update.
				conflicts.push({
					path: item.path,
					localContent,
					remoteContent: '',
					expectedSha: baselineSha,
					remoteSha: null,
					isDelete: false
				});
			}
		} else if (!isDelete && remote && remote.content !== localContent) {
			// Both local and remote created a file at the same path with different content.
			conflicts.push({
				path: item.path,
				localContent,
				remoteContent: remote.content,
				expectedSha: null,
				remoteSha: remote.sha,
				isDelete: false
			});
		}
	}

	if (conflicts.length === 0) {
		return { kind: 'clean_rebase', newParentSha };
	}

	return {
		kind: 'file_conflict',
		newParentSha,
		conflicts
	};
}

/**
 * Detect whether an error thrown by a remote provider indicates a branch-tip
 * or optimistic-concurrency conflict (HTTP 409 / 412, `RemoteConflictError`,
 * or provider-specific GraphQL / GitLab fast-forward mismatch messages).
 */
export function isBranchTipConflictError(err: unknown): boolean {
	if (!err || typeof err !== 'object') return false;
	if (err instanceof RemoteConflictError) return true;

	const record = err as {
		type?: unknown;
		status?: unknown;
		statusCode?: unknown;
		message?: unknown;
		cause?: unknown;
	};

	if (record.type === 'remote-conflict') return true;

	const status = typeof record.status === 'number' ? record.status : record.statusCode;
	if (status === 409 || status === 412) return true;

	if (typeof record.message === 'string' && BRANCH_TIP_CONFLICT_RE.test(record.message)) {
		return true;
	}

	if (record.cause && record.cause !== err) {
		return isBranchTipConflictError(record.cause);
	}

	return false;
}

function extractIntegrityHash(text: string): string | null {
	try {
		const { data } = parseFrontmatter(text);
		if (data !== undefined) {
			const value = data['integrity_hash'];
			return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
		}
	} catch {
		// Fall back to line regex when YAML frontmatter is malformed.
	}
	const match = INTEGRITY_HASH_LINE_RE.exec(text);
	return match?.[1] ? match[1].trim() : null;
}

function isFileNotFound(err: unknown): boolean {
	if (err instanceof AdapterNotFoundError) return true;
	if (!err || typeof err !== 'object') return false;
	const record = err as { type?: unknown; name?: unknown };
	return record.type === 'not-found' || record.name === 'NotFoundError';
}

/**
 * Pre-write local disk conflict guard.
 *
 * Reads the current file on disk and verifies its `integrity_hash` still
 * matches `expectedIntegrityHash`. If the file does not exist yet or no
 * baseline hash was provided, returns without error.
 */
export async function assertNoLocalDiskConflict(
	adapter: ReadOnlyDirectoryAdapter,
	path: string,
	expectedIntegrityHash: string | null
): Promise<void> {
	if (!expectedIntegrityHash) return;

	let diskText: string;
	try {
		diskText = await adapter.readTextFile(path);
	} catch (err) {
		if (isFileNotFound(err)) return;
		throw err;
	}

	const diskHash = extractIntegrityHash(diskText);
	if (diskHash !== null && diskHash !== expectedIntegrityHash) {
		throw new LocalConflictError(path, expectedIntegrityHash, diskHash);
	}
	// Also verify the actual computed content hash so external text-editor edits
	// that did not update the YAML `integrity_hash` line are still caught.
	const computedHash = await computeIntegrityHash(stripIntegrityHashLine(diskText));
	if (computedHash !== expectedIntegrityHash) {
		throw new LocalConflictError(path, expectedIntegrityHash, computedHash);
	}
}
