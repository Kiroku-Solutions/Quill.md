/**
 * Mode store — the top-level state machine that decides which "surface"
 * of the app is active.
 *
 * Reactivity: `mode`, `activeHandle`, `localAdapter`, `remoteAdapter`,
 * `proxyWarning`, `lastFetchedAt`, `parentSha` are Svelte 5 `$state`
 * slots; `recentHandles` is `$state.raw` (the array is replaced
 * wholesale on every refresh — a deep proxy would interfere with the
 * HandleRecord shape). The PAT lives ONLY in the `_patScope` closure
 * variable AND in the singleton `CommitQueueStore` — both are
 * deliberately **not** runes, so they are invisible to the reactivity
 * graph (NFR-2 security contract).
 *
 * Three modes:
 *  - `home`   : no folder open. The home screen invites the user to open
 *               a local folder or paste a remote URL.
 *  - `local`  : a local folder handle is active. All stores read/write
 *               through the FSA-backed adapter rooted at the folder.
 *  - `remote` : a remote Git repository has been opened on the edit
 *               branch (FR-5). Stores read/write through a
 *               {@link RemoteWritableAdapter} that fronts the read-only
 *               snapshot and queues mutations against the singleton
 *               commit queue (FR-16).
 *
 * Security contract (NFR-2):
 *  - The PAT exists in two places: (a) sessionStorage under
 *    `quill-md.remote-pat` for silent restore on page refresh, and
 *    (b) the `CommitQueueStore`'s internal `QueueState`, which is the
 *    sole carrier for write-path auth. Both are cleared on `signOut`
 *    and on tab close.
 *  - There is no `pat: string` property anywhere on `ModeStore`. The
 *    only public surface for credential state is
 *    `hasRemoteCredentials: boolean` and the `commitQueue` (which
 *    holds the PAT internally).
 *  - The `proxyWarning` accessor is safe to expose: it contains only
 *    the proxy host, never the PAT or the Authorization header.
 *
 * Persisted folder handles (ERS §5.5) live in IndexedDB. The store
 * reads/writes them via `handleStore` (Step 4) on `bootstrap()` and
 * `openLocalFolder()` / `switchFolder()` / `signOut()`.
 */

import { allowedPath } from '../../../server/team-paths.js';
import { t } from '../ui/strings';
import { teamRequest, type TeamMember } from '../adapters/team';
import { handleStore } from '../adapters/index.ts';
import {
	clearCache,
	fetchSubtree,
	makeCacheKey,
	type CacheKey,
	type RepoUrl,
	type Branch
} from '../adapters/remote.ts';
import { RemoteWritableAdapter } from '../adapters/remote-writable.ts';
import {
	createCommitQueueStore,
	type CommitQueueStore,
	type QueueState
} from './commit-queue.svelte.ts';
import { clearPat, readPat, readSessionMeta, writePat, writeSessionMeta } from './pat-storage.ts';
import type { HandleRecord } from '../adapters/handle-store.ts';
import type { WritableDirectoryAdapter } from '../adapters/directory-adapter.ts';
import { isFsaAvailable } from '../adapters/feature-detect.ts';
import { StateError } from './errors.ts';
import type { StateContext } from './_context.ts';

/** Top-level application mode. */
export type Mode = 'home' | 'local' | 'remote';

/**
 * Parameters for opening a remote repository.
 *
 * `pat` is consumed by `openRemote(creds, pat)` and is never stored on the
 * store object. The optional overrides mirror `RemoteConfig` (see
 * `src/lib/types/config.ts`) so a caller that already has the loaded config
 * can forward per-project settings without going through a separate code
 * path. Unspecified fields fall back to `DEFAULT_EDIT_BRANCH` and the
 * provider's authenticated user identity.
 */
export interface RemoteCredentials {
	readonly teamProject?: string;
	readonly url: RepoUrl;
	readonly branch: Branch;
	/** Edit branch (overrides `RemoteConfig.edit_branch` and the `quill-md` default). */
	readonly editBranch?: string;
	/** Self-hosted provider base URL (overrides `RemoteConfig.custom_base_url`). */
	readonly customBaseUrl?: string;
	/** Force provider selection when a URL would otherwise be ambiguous. */
	readonly preferredProviderId?: 'github' | 'gitlab';
	/** Commit author name override (overrides `RemoteConfig.commit_author_name`). */
	readonly authorName?: string;
	/** Commit author email override (overrides `RemoteConfig.commit_author_email`). */
	readonly authorEmail?: string;
	/** Force read-only mode even if a PAT is present. */
	readonly readOnly?: boolean;
}

/**
 * The reactive surface of the mode store. The `_internal` field carries the
 * dependencies (e.g. the local-fs adapter factory, the IndexedDB shim) and
 * is injected by tests; production callers omit it.
 */
export interface ModeStore {
	readonly teamMember?: TeamMember | null;
	readonly mode: Mode;
	readonly activeHandle: FileSystemDirectoryHandle | null;
	readonly recentHandles: readonly HandleRecord[];
	readonly hasRemoteCredentials: boolean;
	/**
	 * CORS proxy warning text returned by the most recent remote fetch
	 * (either `openRemote` or `refreshRemote`). `null` when no remote
	 * is active, or after `signOut()`.
	 *
	 * Safe to expose on the public surface: it contains only the proxy
	 * host (e.g. `cors.isomorphic-git.org`), never the PAT or the
	 * Authorization header (NFR-2). The UI is expected to surface this
	 * as a non-blocking banner (FR-12).
	 */
	readonly proxyWarning: string | null;
	/**
	 * Wall-clock timestamp (`Date.now()`) of the last successful
	 * `openRemote` / `refreshRemote` call. `null` when no remote is
	 * active, or after `signOut()`. Surfaced by the `EditToolbar` as
	 * the "Last fetched" indicator. Updated atomically with
	 * `remoteAdapter` so the toolbar's `formatRelative` read stays
	 * consistent with the adapter it is reading through.
	 */
	readonly lastFetchedAt: number | null;
	/** The URL of the currently active remote repository, if any. */
	readonly remoteUrl: RepoUrl | null;
	/** Writable adapter bound when a local folder handle is active. */
	readonly localAdapter: WritableDirectoryAdapter | null;
	/**
	 * Writable adapter bound when a remote repository is open.
	 *
	 * The remote mode is now write-capable (FR-5, FR-16): writes go
	 * through the {@link RemoteWritableAdapter}, which translates
	 * `writeTextFile` / `removeFile` / `moveFile` into queued commits
	 * against the edit branch. The underlying read-only snapshot is
	 * kept inside the writable adapter for read fallback.
	 */
	readonly remoteAdapter: WritableDirectoryAdapter | null;
	/**
	 * The singleton {@link CommitQueueStore} bound to the active remote
	 * session. The toolbar reads `depth` for the pending-write badge
	 * and `lastError` for the conflict Alert. The `start` / `setSession`
	 * / `stop` lifecycle is driven by `openRemote` / `refreshRemote` /
	 * `signOut`; consumers should never call those directly.
	 */
	readonly commitQueue: CommitQueueStore;
	/** Edit branch the remote mode is committing to (`quill-md` by default). */
	readonly editBranch: string | null;
	/** Whether the remote mode is read-only (no PAT provided). */
	readonly isReadOnly: boolean;
	/** The name of the last active folder, shown if permission is dropped on reload. */
	readonly lastActiveFolder: string | null;
	/** Provider id the remote session is using (`github` / `gitlab`). */
	readonly providerId: string | null;
	/**
	 * The branch tip SHA the next `commitBatch` will build on. Updated
	 * after every successful flush (and on `refreshRemote`). Surfaced
	 * for tests; not consumed by the UI today.
	 */
	readonly parentSha: string | null;
	/**
	 * `true` right after `openRemote` newly creates the edit branch on the
	 * remote provider. Cleared by `dismissBranchCreated`, `signOut`, or
	 * switching to local mode.
	 */
	readonly branchCreated: boolean;

	readonly bootstrap: () => Promise<void>;
	readonly dismissBranchCreated: () => void;
	readonly openLocalFolder: (handle: FileSystemDirectoryHandle) => Promise<void>;
	readonly switchFolder: () => Promise<FileSystemDirectoryHandle | null>;
	readonly openRemote: (creds: RemoteCredentials, pat: string) => Promise<void>;
	/**
	 * Re-fetch the remote subtree without dropping the cached handle.
	 *
	 * **Contract (sub-phase 6F, the smallest v0 change):**
	 *  - Requires `mode === 'remote'`; otherwise throws
	 *    {@link RemotePatRequired} (the toolbar redirects the user to
	 *    `/` so they can re-open the remote and re-supply a PAT).
	 *  - The PAT is **not** persisted (NFR-2). `refreshRemote(pat)`
	 *    always takes a fresh PAT from the caller — the
	 *    `RemoteToolbar` collects it from a tiny modal that mirrors
	 *    the home page's open-remote form.
	 *  - On success: swaps `remoteAdapter` for the freshly fetched
	 *    subtree, updates `lastFetchedAt = Date.now()`, and reloads
	 *    the issues / config / templates stores through
	 *    {@link onRefreshSuccess} (the layout wires this in 6C).
	 *  - On failure (network, auth, partial clone error): re-throws and
	 *    leaves the existing `remoteAdapter` bound so the user keeps
	 *    their cached subtree (NFR-7: "A failed remote fetch MUST NOT
	 *    corrupt the cached state").
	 */
	readonly refreshRemote: (pat: string) => Promise<void>;
	readonly signOut: () => Promise<void>;
	/**
	 * Drop the cached clone for a given {@link CacheKey} (or, when
	 * `key` is omitted, for the currently-bound remote session).
	 *
	 * Contract (sub-phase 7C):
	 *  - If `key` is `undefined` AND the store has an active remote
	 *    session (`_patScope` is set), the key is derived from
	 *    `makeCacheKey(url, branch, 'pending' as Sha)` and forwarded to
	 *    `clearCache`. The cached LightningFS clone is destroyed.
	 *  - If `key` is `undefined` AND there is no active remote
	 *    session, throws {@link RemotePatRequiredError} — the user has
	 *    not opened a remote and there is no scope to derive a key from.
	 *  - If `key` is supplied, it is validated via `isCacheKey`
	 *    (defence-in-depth — the type already brands `CacheKey`, but
	 *    callers may cast through `unknown`) and forwarded to
	 *    `clearCache`. On an invalid key, `clearCache` throws
	 *    `RemoteFetchError` and the error propagates.
	 *  - On success, the existing `remoteAdapter` stays bound (NFR-7).
	 *    The next `refreshRemote(pat)` rebuilds the cache from the
	 *    remote; the user is not silently knocked offline.
	 *  - Failure propagates; the cache key was either not cleared (most
	 *    IO failures) or was cleared but the caller does not know (we
	 *    do not offer transactional semantics here — `clearCache`
	 *    does best-effort).
	 */
	readonly clearRemoteCache: (key?: CacheKey) => Promise<void>;
}

/**
 * Injectable adapters — production code uses the real FSA-backed
 * `LocalFsAdapter`; tests pass a `MemoryFsAdapter` so they run in pure Node.
 *
 * Kept minimal: only the surface the mode store actually uses.
 */
export interface ModeStoreDeps {
	/** Factory that turns a directory handle into a {@link WritableDirectoryAdapter}. */
	readonly createLocalAdapter?: (handle: FileSystemDirectoryHandle) => WritableDirectoryAdapter;
	/** IndexedDB-backed handle persistence. Defaults to the singleton from `handle-store.ts`. */
	readonly handles?: typeof handleStore;
	/**
	 * Optional callback invoked after every successful remote fetch
	 * (both `openRemote` and `refreshRemote`). The layout wires this to
	 * a `reload issues / config / templates` orchestration; the mode
	 * store itself stays out of the business of driving other stores.
	 *
	 * Defaults to a no-op so the contract is opt-in and tests can
	 * omit it.
	 */
	readonly onRefreshSuccess?: () => Promise<void>;
}

/**
 * Error thrown when the user tries to refresh the remote subtree
 * without supplying a PAT (or while not in remote mode). The
 * `RemoteToolbar` catches this and shows the re-prompt flow; the
 * page-level catch redirects the user to `/` so they can re-open the
 * remote from the home screen.
 *
 * Distinct from `StateError` because the credential-flow contract is
 * a mode-store concern, not a generic state-layer error.
 */
export class RemotePatRequiredError extends Error {
	readonly name = 'RemotePatRequiredError';
	constructor(message = 'A PAT is required to refresh the remote subtree') {
		super(message);
	}
}

/**
 * Build a {@link ModeStore} rooted at the given {@link StateContext}.
 *
 * @param ctx       the adapter + signal bundle (the local adapter reads from
 *                  `ctx.adapter` once it is bound to a folder).
 * @param deps      optional test seams; production callers omit this.
 */
export function createModeStore(ctx: StateContext, deps: ModeStoreDeps = {}): ModeStore {
	const handles = deps.handles ?? handleStore;
	const createLocal = deps.createLocalAdapter;
	const onRefreshSuccess = deps.onRefreshSuccess ?? (async () => undefined);

	// ─── Reactive state (Svelte 5 runes) ────────────────────────────────
	let mode = $state<Mode>('home');
	let activeHandle = $state<FileSystemDirectoryHandle | null>(null);
	let recentHandles = $state.raw<HandleRecord[]>([]);
	let localAdapter = $state<WritableDirectoryAdapter | null>(null);
	let remoteAdapter = $state<WritableDirectoryAdapter | null>(null);
	// Edit branch the remote mode commits to. Default `quill-md`; settable
	// via `openRemote({editBranch})`. Surfaced in the TopBar / EditToolbar.
	let editBranch = $state<string | null>(null);
	// Provider id the remote session is using (`github` / `gitlab`). Surfaced
	// in the EditToolbar pill so the user knows which API their PAT is
	// hitting.
	let providerId = $state<string | null>(null);
	// CORS proxy warning text. Populated by openRemote from
	// fetchSubtree's `proxyWarning` field; cleared on signOut. Safe
	// to expose on the public surface — see the `proxyWarning` getter.
	let proxyWarning = $state<string | null>(null);
	// Timestamp (Date.now()) of the last successful remote fetch. Used by
	// the EditToolbar's "Last fetched: N min ago" indicator. Atomically
	// bumped with `remoteAdapter` so the toolbar's `formatRelative` read
	// stays consistent with the adapter it is reading through.
	let lastFetchedAt = $state<number | null>(null);
	// Current branch tip SHA the queue will build on. Surfaced for tests;
	// the UI does not read it today.
	let parentSha = $state<string | null>(null);
	// Whether the current remote session is read-only.
	let isReadOnly = $state<boolean>(false);
	// Whether `openRemote` just created the edit branch on the remote.
	let branchCreated = $state<boolean>(false);
	// Last active local folder name, used to prompt user for permission on reload.
	let lastActiveFolder = $state<string | null>(null);
	// Singleton commit queue — started in `openRemote`, re-armed in
	// `refreshRemote`, stopped in `signOut`. The queue holds the PAT
	// for the duration of the session (cleared on `signOut` / tab close).
	const commitQueue = createCommitQueueStore();
	// PAT lives ONLY in this closure. Never read after openRemote returns.
	// Deliberately NOT a rune — keeping it out of the reactivity graph is
	// a security boundary (NFR-2): no consumer can subscribe to a PAT slot
	// because there is no PAT slot in the public surface.
	let teamMember = $state<TeamMember | null>(null);
	let _patScope: { url: RepoUrl; branch: Branch } | null = null;

	// ─── Internal helpers ──────────────────────────────────────────────

	function hasRemoteCredentials(): boolean {
		return _patScope !== null;
	}

	async function readRecent(): Promise<void> {
		recentHandles = await handles.getRecent();
	}

	async function persistHandle(handle: FileSystemDirectoryHandle): Promise<void> {
		await handles.setActive(handle);
		await readRecent();
	}

	async function tryQueryPermission(handle: FileSystemDirectoryHandle): Promise<PermissionState> {
		// `queryPermission` is browser-only. The cast keeps the store testable
		// on Node by routing through a `handle as unknown as ...` boundary.
		const h = handle as unknown as {
			queryPermission?: (opts: { mode: 'readwrite' | 'read' }) => Promise<PermissionState>;
		};
		if (typeof h.queryPermission !== 'function') {
			// Non-FSA handle (e.g. the test stub). Treat as already granted.
			return 'granted';
		}
		return h.queryPermission({ mode: 'readwrite' });
	}

	async function tryRequestPermission(handle: FileSystemDirectoryHandle): Promise<PermissionState> {
		const h = handle as unknown as {
			requestPermission?: (opts: { mode: 'readwrite' | 'read' }) => Promise<PermissionState>;
		};
		if (typeof h.requestPermission !== 'function') return 'granted';
		return h.requestPermission({ mode: 'readwrite' });
	}

	// ─── Public actions ────────────────────────────────────────────────

	let restoring: Promise<void> | null = null;
	function bootstrap(): Promise<void> {
		restoring ??= restoreSession().finally(() => {
			restoring = null;
		});
		return restoring;
	}
	async function restoreSession(): Promise<void> {
		// Remote-session restoration (FR-5 silent restore). If the previous
		// session left a PAT + session metadata in sessionStorage, attempt a
		// low-cost refresh. A successful refresh restores the adapter without
		// re-prompting the user; a stale PAT drops the session silently.
		const persistedPat = readPat();
		const persistedMeta = readSessionMeta();
		if (persistedMeta && (persistedMeta.teamProject || persistedPat)) {
			try {
				await openRemote(
					{
						url: persistedMeta.url,
						teamProject: persistedMeta.teamProject,
						branch: persistedMeta.editBranch,
						editBranch: persistedMeta.editBranch,
						customBaseUrl: persistedMeta.customBaseUrl,
						readOnly: persistedMeta.readOnly
					},
					persistedMeta.teamProject ? '' : (persistedPat ?? '')
				);
				return;
			} catch {
				clearPat();
				// Fall through to the local-folder bootstrap path below.
			}
		}

		const record = await handles.getActive();
		if (!record) {
			mode = 'home';
			await readRecent();
			return;
		}
		const permission = await tryQueryPermission(record.handle);
		if (permission !== 'granted') {
			// Persist as recent but do NOT make it active.
			lastActiveFolder = record.handle.name;
			mode = 'home';
			await readRecent();
			return;
		}
		activeHandle = record.handle;
		if (createLocal) {
			localAdapter = createLocal(record.handle);
		}
		mode = 'local';
		await readRecent();
	}

	async function openLocalFolder(handle: FileSystemDirectoryHandle): Promise<void> {
		const permission = await tryQueryPermission(handle);
		const effective = permission === 'granted' ? 'granted' : await tryRequestPermission(handle);
		if (effective !== 'granted') {
			// User denied; stay on home and surface the recent list.
			mode = 'home';
			await readRecent();
			return;
		}
		activeHandle = handle;
		if (createLocal) localAdapter = createLocal(handle);
		if (teamMember) {
			commitQueue.stop();
			teamMember = null;
			clearPat();
		}
		// Drop any remote session — switching folder is a sign-out from remote.
		_patScope = null;
		remoteAdapter = null;
		await persistHandle(handle);
		mode = 'local';
	}

	async function switchFolder(): Promise<FileSystemDirectoryHandle | null> {
		// Open the directory picker via the FSA API and bind the new handle.
		// Step 6 (UC-6) wires this to the toolbar's "Switch folder" button.
		// In environments without FSA (Firefox / Safari) we throw so the UI
		// can fall back to the home screen.
		if (!isFsaAvailable()) {
			throw new Error('Directory picker is unavailable in this environment');
		}
		const handle = await (
			window as unknown as {
				showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>;
			}
		).showDirectoryPicker();
		await openLocalFolder(handle);
		return handle;
	}

	/**
	 * Consume a raw PAT and return the (non-secret) credentials pair plus
	 * the read-only remote adapter and the rest of the fetch result.
	 *
	 * PAT lifetime contract (NFR-2):
	 *  - The `pat` parameter exists ONLY in this function's argument list.
	 *  - It is forwarded to the provider via `fetchSubtree` and then
	 *    dropped on return.
	 *  - Nothing outside this function ever observes the PAT value. The
	 *    returned `scope` is the non-secret `(url, branch)` pair, which
	 *    the rest of the app uses as the "I have remote credentials"
	 *    signal without ever seeing the secret.
	 *  - The returned `adapter` is the read-only snapshot; the writable
	 *    surface is layered on top by the caller (`openRemote` /
	 *    `refreshRemote`).
	 */
	async function consumePatAndFetch(
		creds: RemoteCredentials,
		pat: string
	): Promise<{
		fetchResult: Awaited<ReturnType<typeof fetchSubtree>>;
		scope: { url: RepoUrl; branch: Branch };
	}> {
		const author =
			creds.authorName || creds.authorEmail
				? {
						name: creds.authorName ?? 'quill.md',
						email: creds.authorEmail ?? 'noreply@quill.md'
					}
				: undefined;
		const fetchResult = await fetchSubtree({
			url: creds.url,
			branch: creds.branch,
			pat,
			readOnly: creds.readOnly,
			editBranch: creds.editBranch,
			customBaseUrl: creds.customBaseUrl,
			preferredProviderId: creds.preferredProviderId,
			teamProject: creds.teamProject,
			commitAuthor: author
		});
		return {
			fetchResult,
			scope: { url: creds.teamProject ? fetchResult.url : creds.url, branch: creds.branch }
		};
	}

	function checkTeamWrite(path: string) {
		if (teamMember && !allowedPath(teamMember.role, path, teamMember.issueRoot))
			throw new Error(t('team.denied'));
	}
	async function openRemote(creds: RemoteCredentials, pat: string): Promise<void> {
		const { fetchResult, scope } = await consumePatAndFetch(creds, pat);
		_patScope = scope;
		editBranch = fetchResult.editBranch;
		providerId = fetchResult.providerId;
		parentSha = fetchResult.sha;
		// No CORS proxy warning in the new architecture — provider REST
		// APIs ship permissive CORS. The `proxyWarning` slot is kept
		// (always null) for backwards compatibility with consumers that
		// read it (e.g. TopBar's `ProxyWarningBanner` mount guard).
		proxyWarning = null;
		proxyWarning = null;
		// Stamp the fetch timestamp so the toolbar can show "Last fetched".
		lastFetchedAt = Date.now();
		teamMember = fetchResult.teamMember ?? null;
		isReadOnly = teamMember ? teamMember.role === 'reader' : !pat || creds.readOnly === true;
		// Persist the PAT to sessionStorage (ERS C-6 amendment) so a refresh
		// does not re-prompt the user. Cleared on `signOut` and on tab close.
		if (teamMember) clearPat();
		else writePat(pat);
		// Persist the non-secret session metadata alongside the PAT so a
		// refresh can silently restore the remote session without the user
		// re-submitting the URL / branch / provider. The PAT itself never
		// touches this struct — it lives in a separate sessionStorage key.
		writeSessionMeta({
			providerId: fetchResult.providerId,
			url: scope.url,
			teamProject: teamMember?.project,
			editBranch: fetchResult.editBranch as Branch,
			customBaseUrl: creds.customBaseUrl,
			readOnly: isReadOnly,
			displayName: fetchResult.author.name,
			authorLogin: fetchResult.author.name
		});
		// Start the commit queue with the active session's metadata.
		// The queue holds the PAT for the duration of the session — it is
		// the only place the PAT lives past the openRemote return boundary
		// (apart from sessionStorage), and `stop()` drops it on `signOut`.
		const queueState: QueueState = {
			providerId: fetchResult.providerId,
			parsed: fetchResult.parsed,
			teamProject: teamMember?.project,
			editBranch: fetchResult.editBranch,
			author: fetchResult.author,
			pat,
			parentSha: fetchResult.sha
		};
		if (isReadOnly) {
			commitQueue.stop();
			// Type cast because we know it's read-only and mutations will fail/be blocked.
			remoteAdapter = fetchResult.adapter as unknown as WritableDirectoryAdapter;
		} else {
			commitQueue.start(queueState);
			remoteAdapter = new RemoteWritableAdapter({
				readOnly: fetchResult.adapter,
				checkWrite: teamMember ? checkTeamWrite : undefined,
				queue: commitQueue
			});
		}

		// Remote Mode is write-capable (FR-5); clear any local session markers.
		activeHandle = null;
		localAdapter = null;
		branchCreated = fetchResult.branchCreated === true;
		mode = 'remote';
		await onRefreshSuccess();
	}

	async function refreshRemote(pat: string): Promise<void> {
		// The cached scope (url, branch) is the only credential we keep;
		// the PAT must be supplied fresh by the caller (NFR-2).
		if (!_patScope) {
			throw new RemotePatRequiredError(
				'refreshRemote requires an active remote session (mode === "remote")'
			);
		}
		if (mode !== 'remote') {
			throw new RemotePatRequiredError(
				'refreshRemote requires an active remote session (mode === "remote")'
			);
		}
		// Defensive: a malformed PAT argument (empty / whitespace) is the
		// same UX as no session — surface the re-prompt path. The bare
		// openRemote form rejects empty values too; we mirror that here so
		// the toolbar does not need a separate validation step.
		if (!teamMember && (typeof pat !== 'string' || pat.trim() === '')) {
			throw new RemotePatRequiredError('refreshRemote requires a non-empty PAT');
		}
		const scope = _patScope;
		// Snapshot the existing adapter so we can roll back on failure
		// (NFR-7: "A failed remote fetch MUST NOT corrupt the cached state").
		// We only swap `remoteAdapter` after the new fetch resolves; on
		// rejection the existing adapter remains bound and the user keeps
		// their cached subtree.
		const previousAdapter = remoteAdapter;
		let fetchResult: Awaited<ReturnType<typeof consumePatAndFetch>>['fetchResult'];
		try {
			const next = await consumePatAndFetch(
				{
					...scope,
					teamProject: teamMember?.project,
					editBranch: editBranch ?? scope.branch,
					readOnly: isReadOnly
				},
				pat
			);
			fetchResult = next.fetchResult;
			if (teamMember && commitQueue.depth && teamMember.branch !== fetchResult.editBranch)
				throw new Error(t('team.conflict'));
			editBranch = fetchResult.editBranch;
			providerId = fetchResult.providerId;
		} catch (cause) {
			// Re-throw with the existing adapter left in place. Do NOT
			// clear `lastFetchedAt` — it still describes the cache the
			// user is reading through.
			throw cause instanceof Error ? cause : new StateError('internal', String(cause), { cause });
		}
		if (fetchResult.teamMember) {
			teamMember = fetchResult.teamMember;
			isReadOnly = teamMember.role === 'reader';
			if (isReadOnly) commitQueue.stop();
		}
		// Commit: swap adapter, bump timestamp, re-arm the queue with the
		// new parent SHA. The queue's pending writes survive the refresh
		// (per `setSession` semantics); only the session metadata rotates.
		remoteAdapter = isReadOnly
			? (fetchResult.adapter as unknown as WritableDirectoryAdapter)
			: new RemoteWritableAdapter({
					readOnly: fetchResult.adapter,
					checkWrite: teamMember ? checkTeamWrite : undefined,
					queue: commitQueue
				});
		parentSha = fetchResult.sha;
		proxyWarning = null;
		lastFetchedAt = Date.now();
		if (!isReadOnly)
			commitQueue.setSession({
				providerId: fetchResult.providerId,
				parsed: fetchResult.parsed,
				teamProject: teamMember?.project,
				editBranch: fetchResult.editBranch,
				author: fetchResult.author,
				pat,
				parentSha: fetchResult.sha
			});
		await onRefreshSuccess();
		// `previousAdapter` is captured to make the rollback contract
		// explicit; it is not used after the swap because the old
		// adapter's IndexedDB snapshot is read-only and GC-eligible.
		void previousAdapter;
	}

	async function signOut(): Promise<void> {
		if (teamMember) {
			try {
				await teamRequest(teamMember.project + '/logout', {});
			} catch (error) {
				if ((error as { status?: number }).status !== 403) throw error;
			}
		}
		teamMember = null;
		// Stop the commit queue first so a pending flush cannot land a
		// commit after the PAT is cleared from sessionStorage.
		commitQueue.stop();
		_patScope = null;
		remoteAdapter = null;
		activeHandle = null;
		localAdapter = null;
		proxyWarning = null;
		lastFetchedAt = null;
		editBranch = null;
		providerId = null;
		parentSha = null;
		isReadOnly = false;
		branchCreated = false;
		lastActiveFolder = null;
		clearPat();
		await handles.clearActive();
		await readRecent();
		mode = 'home';
	}

	/**
	 * Implementation of {@link ModeStore.clearRemoteCache}. See the
	 * interface docstring for the full contract.
	 *
	 * Implementation notes:
	 *  - The "no session, no key" branch throws
	 *    {@link RemotePatRequiredError} rather than a generic Error so
	 *    callers (the toolbar) can branch on the same type as
	 *    `refreshRemote`.
	 *  - The `_patScope` branch uses `'pending' as Sha` to build the
	 *    key — the v0 cache uses the `(url, branch)` pair as the LFS
	 *    DB name and the SHA is purely the per-fetch cache key (see
	 *    `makeLfsDbName`). Forcing `'pending'` keeps a stable identity
	 *    across refreshes.
	 *  - On success, we leave the `remoteAdapter` rune bound. The
	 *    adapter is still pointing at the (now-cleared) LightningFS
	 *    volume, so the next read returns `AdapterNotFoundError` /
	 *    empty listings. The user must re-refresh to repopulate; we
	 *    do not silently swap to a fresh adapter (which would itself
	 *    be a fresh empty volume — same outcome with extra
	 *    complexity).
	 */
	async function clearRemoteCache(key?: CacheKey): Promise<void> {
		if (key === undefined) {
			if (!_patScope) {
				throw new RemotePatRequiredError(
					'clearRemoteCache() with no key requires an active remote session'
				);
			}
			// The session's (url, branch) pair is enough to identify the
			// cached snapshot. Drop every snapshot when no key is
			// supplied — the user can re-open to repopulate.
			await clearCache(makeCacheKey(_patScope.url, _patScope.branch, 'pending'));
			return;
		}
		await clearCache(key);
	}

	function dismissBranchCreated(): void {
		branchCreated = false;
	}

	return {
		get mode() {
			return mode;
		},
		get activeHandle() {
			return activeHandle;
		},
		get recentHandles() {
			return recentHandles;
		},
		get hasRemoteCredentials() {
			return hasRemoteCredentials();
		},
		get proxyWarning() {
			return proxyWarning;
		},
		get lastFetchedAt() {
			return lastFetchedAt;
		},
		get teamMember() {
			return teamMember;
		},
		get remoteUrl() {
			return _patScope?.url ?? null;
		},
		get localAdapter() {
			return localAdapter;
		},
		get remoteAdapter() {
			return remoteAdapter;
		},
		get commitQueue() {
			return commitQueue;
		},
		get editBranch() {
			return editBranch;
		},
		get isReadOnly() {
			return isReadOnly;
		},
		get lastActiveFolder() {
			return lastActiveFolder;
		},
		get providerId() {
			return providerId;
		},
		get parentSha() {
			return parentSha;
		},
		get branchCreated() {
			return branchCreated;
		},
		bootstrap,
		dismissBranchCreated,
		openLocalFolder,
		switchFolder,
		openRemote,
		refreshRemote,
		signOut,
		clearRemoteCache
	};
}
