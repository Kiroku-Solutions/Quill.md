<!--
	EditToolbar.svelte — unified toolbar for the active view (Local Mode
	OR Remote Edit Mode). Replaces the previous Local + Remote toolbar
	split once Remote Mode became write-capable.

	Local Mode:
	  - "New issue", "Import .md", "Refresh", trash count.
	  - All writes go through the local adapter synchronously.

	Remote Edit Mode (FR-5):
	  - "New issue", "Import .md", "Refresh", "Push now" (commit queue flush).
	  - The pending-write badge mirrors the CommitQueueStore.depth.
	  - Provider pill (GitHub / GitLab) and the edit-branch label.
	  - "Sign out" → clears PAT from sessionStorage.
	  - Conflict banner surfaces `RemoteConflictError` from the commit queue.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { MediaQuery } from 'svelte/reactivity';
	import { Button, Tooltip, Alert } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { TRASH_DIRECTORY } from '$lib/adapters';
	import { isAnyRemoteError } from '$lib/adapters/feature-detect';
	import { RemoteBranchMissingError } from '$lib/adapters/errors';
	import Globe from '@lucide/svelte/icons/globe';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Laptop from '@lucide/svelte/icons/laptop';
	import Home from '@lucide/svelte/icons/home';
	import MoreHorizontal from '@lucide/svelte/icons/more-horizontal';
	import UploadCloud from '@lucide/svelte/icons/upload-cloud';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Download from '@lucide/svelte/icons/download';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import NewIssueModal from './NewIssueModal.svelte';
	import EmptyTrashModal from './EmptyTrashModal.svelte';
	import ConflictResolutionModal from './ConflictResolutionModal.svelte';
	import LinkDeviceModal from './LinkDeviceModal.svelte';
	import WorkspaceHeader from './WorkspaceHeader.svelte';
	import { getStores } from '$lib/state';
	import { matchesIssueViewFilter } from '$lib/services/issue-view-filter';

	const stores = getStores();
	// The commit queue is a singleton owned by the mode store
	// (`ModeStore.commitQueue`). Lifecycle (`start` / `setSession` /
	// `stop`) is driven by `openRemote` / `refreshRemote` / `signOut`.
	// We just read it for the pending-depth badge and the conflict alert.
	const commitQueue = stores.mode.commitQueue;

	const isRemote = $derived(stores.mode.mode === 'remote');
	const viewLabel = $derived(stores.view.view);
	const hasWorkspaceHeader = $derived(['list', 'kanban', 'gantt'].includes(viewLabel));
	const compactToolbar = new MediaQuery('(width < 48rem)');
	const issueCount = $derived(stores.issues.issues.length);
	const dirtyCount = $derived(stores.issues.dirty.size);
	const pendingDepth = $derived(commitQueue.depth);
	const queueError = $derived(commitQueue.lastError);
	const queueConflicts = $derived(commitQueue.conflicts);
	const isFlushing = $derived(commitQueue.flushing);

	let newIssueOpen = $state(false);
	let emptyTrashOpen = $state(false);
	let conflictModalOpen = $state(false);
	let linkDeviceOpen = $state(false);
	let sessionMenuOpen = $state(false);
	let resolvingConflict = $state(false);
	let refreshing = $state(false);
	let importing = $state(false);
	let refreshError = $state<string | null>(null);
	let trashCount = $state(0);
	let patPromptOpen = $state(false);
	let promptPat = $state('');
	const exportDocs = $derived.by(() => {
		const filteredIssues = Array.from(stores.issues.byId.values())
			.filter((li) => {
				const f = stores.filter.filter;
				if (hasWorkspaceHeader)
					return matchesIssueViewFilter(li, f, stores.config.config?.statuses);
				if (f.statusCategory && f.statusCategory !== 'all') {
					const cfg = stores.config.config;
					if (cfg) {
						const statusDef = cfg.statuses.find((s) => s.id === li.issue.fields.status);
						const isClosed = statusDef?.category === 'done' || statusDef?.category === 'cancelled';
						if (f.statusCategory === 'open' && isClosed) return false;
						if (f.statusCategory === 'closed' && !isClosed) return false;
					}
				}
				if (f.status && li.issue.fields.status !== f.status) return false;
				if (f.type && li.issue.fields.issueType !== f.type) return false;
				if (f.sprintId) {
					const inSprint =
						li.issue.fields.sprintId === f.sprintId ||
						li.issue.fields.relations.some((r) => r.id === f.sprintId);
					if (!inSprint) return false;
				}
				if (f.q) {
					const needle = f.q.toLowerCase();
					if (
						!li.issue.fields.title.toLowerCase().includes(needle) &&
						!li.issue.sections.some((s) => s.markdown.toLowerCase().includes(needle))
					) {
						return false;
					}
				}
				return true;
			})
			.map((li) => li.issue);

		return { type: 'issues' as const, data: filteredIssues };
	});

	async function readTrashCount(): Promise<void> {
		const adapter = stores.mode.localAdapter;
		if (!adapter) {
			trashCount = 0;
			return;
		}
		try {
			const entries = await adapter.listDirectory(TRASH_DIRECTORY);
			trashCount = entries.filter((e) => e.kind === 'file').length;
		} catch {
			trashCount = 0;
		}
	}

	$effect(() => {
		void stores.issues.issues.length;
		void stores.mode.localAdapter;
		void readTrashCount();
	});

	async function refresh(): Promise<void> {
		refreshing = true;
		refreshError = null;
		try {
			if (stores.mode.teamMember) {
				await stores.mode.refreshRemote('');
			} else if (isRemote) {
				promptPat = '';
				patPromptOpen = true;
			} else {
				await stores.issues.load();
			}
		} catch (cause) {
			refreshError = (cause as Error).message;
		} finally {
			refreshing = false;
		}
	}

	async function submitRefreshPat(): Promise<void> {
		if (promptPat.trim() === '') return;
		patPromptOpen = false;
		refreshing = true;
		refreshError = null;
		try {
			await stores.mode.refreshRemote(promptPat.trim());
			await stores.issues.load();
		} catch (cause) {
			const name = (cause as { name?: string }).name;
			if (name === 'RemotePatRequiredError') {
				refreshError = t('common.remoteSessionExpired');
			} else if (cause instanceof RemoteBranchMissingError) {
				refreshError = t('common.remoteBranchMissing', { branch: cause.branch });
			} else {
				refreshError = (cause as Error).message;
			}
		} finally {
			refreshing = false;
		}
	}

	function cancelRefreshPat(): void {
		patPromptOpen = false;
		promptPat = '';
	}

	async function pushNow(): Promise<void> {
		await commitQueue.flushNow('chore(quill.md): push pending changes');
	}

	function reconcileRemoteConflict(item: {
		path: string;
		remoteContent: string | null;
		remoteSha?: string | null;
	}): void {
		const adapter = stores.mode.remoteAdapter as {
			reconcileRemoteFile?: (path: string, content: string | null, sha: string | null) => void;
		} | null;
		if (adapter && typeof adapter.reconcileRemoteFile === 'function') {
			const sha = item.remoteSha ?? null;
			adapter.reconcileRemoteFile(item.path, sha === null ? null : item.remoteContent, sha);
		}
	}

	async function handleResolveConflict(
		path: string,
		resolution: 'keep_mine' | 'keep_theirs'
	): Promise<void> {
		resolvingConflict = true;
		const target = commitQueue.conflicts.find((c) => c.path === path) ?? null;
		try {
			await commitQueue.resolveConflict(path, resolution);
			if (resolution === 'keep_theirs') {
				if (target) reconcileRemoteConflict(target);
				await stores.issues.load();
			}
			if (commitQueue.conflicts.length === 0) {
				conflictModalOpen = false;
			}
		} finally {
			resolvingConflict = false;
		}
	}

	async function handleResolveAllConflicts(resolution: 'keep_mine' | 'keep_theirs'): Promise<void> {
		resolvingConflict = true;
		const snapshot = commitQueue.conflicts.slice();
		try {
			await commitQueue.resolveAllConflicts(resolution);
			if (resolution === 'keep_theirs') {
				for (const item of snapshot) {
					reconcileRemoteConflict(item);
				}
				await stores.issues.load();
			}
			if (commitQueue.conflicts.length === 0) {
				conflictModalOpen = false;
			}
		} finally {
			resolvingConflict = false;
		}
	}

	async function goHome(): Promise<void> {
		sessionMenuOpen = false;
		stores.editor.close();
		await goto(resolve('/'));
	}

	async function signOut(): Promise<void> {
		sessionMenuOpen = false;
		try {
			await stores.mode.signOut();
			stores.editor.close();
			await goto(resolve('/'));
		} catch (error) {
			refreshError = (error as Error).message;
		}
	}

	async function handleImport(): Promise<void> {
		try {
			importing = true;
			refreshError = null;
			if (!('showOpenFilePicker' in window)) {
				refreshError = t('home.fsaUnavailable');
				return;
			}
			const [fileHandle] = await (
				window as unknown as {
					showOpenFilePicker: (opts: unknown) => Promise<{ getFile: () => Promise<File> }[]>;
				}
			).showOpenFilePicker({
				types: [
					{
						description: 'Markdown Files',
						accept: { 'text/markdown': ['.md'] }
					}
				],
				excludeAcceptAllOption: true,
				multiple: false
			});
			const file = await fileHandle.getFile();
			const content = await file.text();
			const newId = await stores.issues.importIssue(content);
			stores.editor.open(newId);
		} catch (e) {
			if (e instanceof DOMException && e.name === 'AbortError') return;
			refreshError = t('editToolbar.importIssueFailed', { msg: (e as Error).message });
		} finally {
			importing = false;
		}
	}

	function openNewIssue(): void {
		newIssueOpen = true;
	}
	function openExport(): void {
		stores.ui.openExport(exportDocs);
	}
	function openEmptyTrash(): void {
		emptyTrashOpen = true;
	}
	function onEmptied(): void {
		trashCount = 0;
		void readTrashCount();
	}

	const providerLabel = $derived(
		isRemote ? (stores.mode.isReadOnly ? 'Remote (read-only)' : 'Remote (editable)') : 'Local'
	);

	const isIssueView = $derived(
		['list', 'kanban', 'graph', 'gantt', 'backlog', 'sprint'].includes(stores.view.view)
	);
</script>

{#if hasWorkspaceHeader}
	<WorkspaceHeader {actions} />
{:else}
	{@render actions()}
{/if}

{#snippet actions()}
	<nav
		class={hasWorkspaceHeader
			? 'flex flex-wrap items-center gap-x-2 gap-y-1.5'
			: 'sticky top-[var(--topbar-height)] z-10 flex flex-wrap items-center gap-3 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur-xl transition-colors duration-[var(--motion-slow)] sm:px-6'}
		class:compact-actions={compactToolbar.current}
		data-testid="edit-toolbar"
	>
		{#if compactToolbar.current}
			{#if !stores.mode.isReadOnly && isIssueView}
				{@render newAction()}
			{/if}
			{@render pendingAction()}
			<details class="group max-w-full min-w-0 open:basis-full">
				<summary
					class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"
				>
					{t('editToolbar.actions')}
					<ChevronDown class="size-4 group-open:rotate-180" aria-hidden="true" />
				</summary>
				<div
					class="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-2"
				>
					{#if !stores.mode.isReadOnly && isIssueView}
						{@render importExport()}
					{/if}
					{@render refreshAction()}
					{#if !isRemote && isIssueView}
						{@render trashAction()}
					{/if}
					{@render signOutAction()}
					{#if isRemote}
						<div class="flex w-full min-w-0 flex-wrap gap-2 px-2 py-1">
							{@render remoteContext()}
						</div>
					{/if}
				</div>
			</details>
			{#if dirtyCount > 0}
				<span class="text-xs text-muted-foreground" data-testid="toolbar-status">
					{t('common.dirtyCount', { n: dirtyCount })}
				</span>
			{/if}
		{:else}
			{#if !stores.mode.isReadOnly && isIssueView}
				{@render newAction()}
				{@render importExport()}
			{/if}

			{@render refreshAction()}

			{@render pendingAction()}

			{#if !hasWorkspaceHeader}
				<span
					class="rounded-md bg-foreground/5 px-2 py-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
					data-testid="toolbar-view-label"
				>
					{viewLabel}
				</span>
			{/if}

			{@render remoteContext()}

			<div
				class={hasWorkspaceHeader
					? 'flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto'
					: 'ml-auto flex items-center gap-2'}
			>
				{#if !isRemote && isIssueView}
					{#if hasWorkspaceHeader}
						{@render trashAction()}
					{:else}
						<Tooltip text={t('editToolbar.trashAria', { n: trashCount })} position="bottom">
							{@render trashAction()}
						</Tooltip>
					{/if}
				{/if}

				{#if !hasWorkspaceHeader || dirtyCount > 0}
					<span
						class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
						data-testid="toolbar-status"
					>
						{#if !hasWorkspaceHeader}{t('common.issueCount', { n: issueCount })} ·{/if}
						{t('common.dirtyCount', { n: dirtyCount })}
					</span>
				{/if}

				{@render signOutAction()}
			</div>
		{/if}

		{#if refreshError}
			<span class="text-xs font-medium text-error" role="alert">{refreshError}</span>
		{/if}
		{#if queueError && isAnyRemoteError(queueError)}
			<div class="mt-2 w-full">
				<Alert variant="error">
					{queueError.message}
					{#if queueConflicts.length > 0}
						<Button
							variant="primary"
							size="sm"
							class="ml-2"
							onclick={() => (conflictModalOpen = true)}
							data-testid="toolbar-resolve-conflicts"
						>
							{t('conflict.resolveButton')}
						</Button>
					{/if}
					{#if queueError.name === 'RemoteConflictError'}
						<Button variant="secondary" size="sm" class="ml-2" onclick={refresh}
							>{t('editToolbar.pullToRefresh')}</Button
						>
					{/if}
				</Alert>
			</div>
		{/if}
	</nav>
{/snippet}

{#snippet newAction()}
	<Button variant="primary" size="sm" onclick={openNewIssue} data-testid="toolbar-new-issue">
		{t('editToolbar.newIssue')}
	</Button>
{/snippet}

{#snippet importExport()}
	<Button
		variant="secondary"
		size="sm"
		loading={importing}
		onclick={handleImport}
		data-testid="toolbar-import-issue"
	>
		{t('editToolbar.importIssue')}
	</Button>
	<Button variant="secondary" size="sm" onclick={openExport} data-testid="toolbar-export">
		<Download class="mr-1 h-4 w-4" aria-hidden="true" />
		{t('editToolbar.export') || 'Export'}
	</Button>
{/snippet}

{#snippet refreshAction()}
	<Button
		variant="ghost"
		size="sm"
		loading={refreshing}
		onclick={refresh}
		data-testid="toolbar-refresh"
	>
		<RefreshCw class="mr-1 h-4 w-4" aria-hidden="true" />
		{t('common.refresh')}
	</Button>
{/snippet}

{#snippet pendingAction()}
	{#if isRemote && pendingDepth > 0}
		<Button
			variant="primary"
			size="sm"
			loading={isFlushing}
			onclick={pushNow}
			data-testid="toolbar-push-now"
		>
			<UploadCloud class="mr-1 h-4 w-4" aria-hidden="true" />
			{t('editToolbar.pushNow', { n: pendingDepth })}
		</Button>
	{/if}
{/snippet}

{#snippet remoteContext()}
	{#if isRemote}
		<span
			class="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-[11px] font-bold tracking-widest text-primary uppercase"
			data-testid="toolbar-provider-pill"
		>
			<Globe class="h-3 w-3" aria-hidden="true" />
			{providerLabel}
		</span>
		<span
			class="inline-flex items-center gap-1 rounded-md bg-foreground/5 px-2 py-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
			data-testid="toolbar-branch-pill"
		>
			<GitBranch class="h-3 w-3" aria-hidden="true" />
			{stores.mode.editBranch ?? 'quill-md'}
		</span>
	{/if}
{/snippet}

{#snippet signOutAction()}
	{#if isRemote}
		<Tooltip text={t('editToolbar.homeTooltip')} position="bottom">
			<Button
				variant="ghost"
				size="sm"
				class="cursor-pointer"
				onclick={goHome}
				data-testid="toolbar-home"
			>
				<Home class="mr-1 h-4 w-4" aria-hidden="true" />
				{t('editToolbar.home')}
			</Button>
		</Tooltip>
		{#if stores.mode.teamMember?.allowMultiDevice}
			<Button
				variant="ghost"
				size="sm"
				class="cursor-pointer"
				onclick={() => (linkDeviceOpen = true)}
				data-testid="toolbar-link-device"
			>
				<Laptop class="mr-1 h-4 w-4" aria-hidden="true" />
				{t('team.linkDeviceButton')}
			</Button>
		{/if}
		<div class="relative">
			<Button
				variant="ghost"
				size="sm"
				class="cursor-pointer px-2"
				aria-label={t('editToolbar.sessionMenuAria')}
				aria-expanded={sessionMenuOpen}
				onclick={() => (sessionMenuOpen = !sessionMenuOpen)}
				data-testid="toolbar-session-menu"
			>
				<MoreHorizontal class="h-4 w-4" aria-hidden="true" />
			</Button>
			{#if sessionMenuOpen}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div class="fixed inset-0 z-30" onclick={() => (sessionMenuOpen = false)}></div>
				<div
					class="absolute left-0 z-40 mt-1.5 max-w-[calc(100vw-2rem)] min-w-48 rounded-lg border border-border bg-surface p-1.5 shadow-lg sm:right-0 sm:left-auto"
					role="menu"
				>
					{#if stores.mode.teamMember?.email}
						<p
							class="truncate border-b border-border/70 px-2.5 py-1.5 text-xs text-muted-foreground"
						>
							{stores.mode.teamMember.email}
						</p>
					{/if}
					<button
						type="button"
						role="menuitem"
						onclick={signOut}
						data-testid="toolbar-signout"
						class="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-error transition-colors duration-200 hover:bg-error/10 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
					>
						<LogOut class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						<span>{t('editToolbar.signOut')}</span>
					</button>
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet trashAction()}
	<button
		type="button"
		class="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
		aria-label={hasWorkspaceHeader || compactToolbar.current
			? t('editToolbar.trashAria', { n: trashCount })
			: undefined}
		onclick={openEmptyTrash}
		data-testid="toolbar-trash"
	>
		<Trash class="h-4 w-4" aria-hidden="true" />
		<span>{t('editToolbar.trashButton', { n: trashCount })}</span>
		<span class="opacity-40">·</span>
		<span>{t('editToolbar.trashEmptyLabel')}</span>
	</button>
{/snippet}

<NewIssueModal bind:open={newIssueOpen} onclose={() => (newIssueOpen = false)} />

<ConflictResolutionModal
	open={conflictModalOpen}
	conflicts={queueConflicts}
	busy={resolvingConflict}
	onresolve={handleResolveConflict}
	onresolveall={handleResolveAllConflicts}
	onclose={() => (conflictModalOpen = false)}
/>

{#if stores.mode.teamMember?.allowMultiDevice}
	<LinkDeviceModal
		bind:open={linkDeviceOpen}
		member={stores.mode.teamMember}
		onclose={() => (linkDeviceOpen = false)}
	/>
{/if}

{#if !isRemote}
	<EmptyTrashModal
		bind:open={emptyTrashOpen}
		adapter={stores.mode.localAdapter}
		count={trashCount}
		onclose={() => (emptyTrashOpen = false)}
		onemptied={onEmptied}
	/>
{/if}

{#if patPromptOpen}
	<div
		class="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
	>
		<div
			class="flex w-[28rem] max-w-full flex-col gap-4 rounded-xl border border-border bg-surface p-6 shadow-xl"
		>
			<h2 class="text-lg font-bold text-foreground">{t('refreshPatPrompt.title')}</h2>
			<p class="text-sm text-muted-foreground">{t('refreshPatPrompt.body')}</p>
			<input
				type="password"
				autocomplete="off"
				spellcheck="false"
				bind:value={promptPat}
				disabled={refreshing}
				placeholder={t('home.remotePatPlaceholder')}
				class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
				data-testid="edit-toolbar-pat-input"
			/>
			<div class="flex justify-end gap-3">
				<Button variant="ghost" size="sm" class="min-h-11 sm:min-h-8" onclick={cancelRefreshPat}>
					{t('common.cancel')}
				</Button>
				<Button
					variant="primary"
					size="sm"
					class="min-h-11 sm:min-h-8"
					disabled={promptPat.trim() === '' || refreshing}
					onclick={submitRefreshPat}
					data-testid="edit-toolbar-pat-submit"
				>
					{t('common.refresh')}
				</Button>
			</div>
		</div>
	</div>
{/if}

<style>
	.compact-actions :global(button) {
		min-height: 2.75rem;
	}
</style>
