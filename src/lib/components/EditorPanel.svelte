<!--
	EditorPanel.svelte — the editor side drawer (sub-phase 6G,
	Remote Edit Mode cut-over).

	Layout: header (id + title + close ×) → integrity warning →
	conflict Alert (when the remote commit queue reports a failure) →
	Tabs (Form / Write / Preview) → footer (Save / Discard / close).
	ESC closes the panel while it is open. The active section lives
	in local `$state`; `editor.patchSection` is the only write path.

	Remote Edit Mode (FR-5): the Save / Discard / Delete actions work
	in both Local and Remote Mode. The Save button commits through the
	same writable adapter as the issues store — Local Mode writes
	through `LocalFsAdapter`, Remote Mode queues a write against the
	commit queue via `RemoteWritableAdapter`. A conflict from the
	remote commit queue surfaces inline as an Alert so the user does
	not have to close the panel to learn the save failed.
-->
<script lang="ts">
	import { getStores } from '$lib/state';
	import { t } from '$lib/ui/strings';
	import { isAnyRemoteError } from '$lib/adapters/feature-detect';
	import Alert from '$lib/ui/Alert.svelte';
	import Button from '$lib/ui/Button.svelte';
	import IconButton from '$lib/ui/IconButton.svelte';
	import Input from '$lib/ui/Input.svelte';
	import Tabs from '$lib/ui/Tabs.svelte';
	import CodeMirrorEditor from '$lib/ui/CodeMirrorEditor.svelte';
	import Tooltip from '$lib/ui/Tooltip.svelte';
	import X from '@lucide/svelte/icons/x';
	import Download from '@lucide/svelte/icons/download';
	import MousePointer2 from '@lucide/svelte/icons/mouse-pointer-2';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Layers from '@lucide/svelte/icons/layers';
	import FormFields from './FormFields.svelte';
	import MarkdownPreview from './MarkdownPreview.svelte';
	import PresenceBar from './PresenceBar.svelte';
	import PresenceCursors from './PresenceCursors.svelte';
	import {
		cloneIssueToEnvironment,
		findLinkedSiblings,
		type LinkedSiblingSummary
	} from '$lib/services/environments';
	import { brandIssueId } from '$lib/state';
	import { buildBasicIdMap, formatBasicIssueId } from '$lib/ui/issue-id';

	const { editor, mode, templates, issues, ui, config, environment } = getStores();
	const basicIds = $derived(buildBasicIdMap(issues.byId.values()));

	type TabId = 'form' | 'write' | 'preview';
	type SharedField = 'status' | 'assignee';

	let activeTab = $state<TabId>('form');
	let _userSection = $state<string | null>(null);
	let focusedField = $state<SharedField | null>(null);
	let linkedSiblings = $state<readonly LinkedSiblingSummary[]>([]);
	let cloningToEnv = $state(false);

	const active = $derived(editor.activeId !== null ? editor.draft : null);
	const activeSyncGroup = $derived(
		typeof active?.issue.customFields.sync_group === 'string'
			? active.issue.customFields.sync_group
			: null
	);
	const unlinkedEnvironments = $derived.by(() => {
		if (!environment?.enabled || !environment.activeEnvId) return [];
		const linkedIds = new Set(linkedSiblings.map((s) => s.envId));
		return environment.environments.filter(
			(env) => env.id !== environment.activeEnvId && !linkedIds.has(env.id)
		);
	});

	$effect(() => {
		const adapter = mode.localAdapter ?? mode.remoteAdapter;
		const envEnabled = environment?.enabled ?? false;
		const envId = environment?.activeEnvId ?? null;
		const cfg = config.config;
		const group = activeSyncGroup;
		if (!adapter || !envEnabled || !envId || !cfg || !group) {
			linkedSiblings = [];
			return;
		}
		let stale = false;
		void findLinkedSiblings(adapter, group, envId, cfg)
			.then((rows) => {
				if (!stale) linkedSiblings = rows;
			})
			.catch(() => {
				if (!stale) linkedSiblings = [];
			});
		return () => {
			stale = true;
		};
	});

	async function handleCloneToEnv(targetEnvId: string): Promise<void> {
		const adapter = mode.localAdapter ?? mode.remoteAdapter;
		const cfg = config.config;
		const envId = environment?.activeEnvId;
		if (!adapter || !cfg || !envId || !active || !targetEnvId || mode.isReadOnly || cloningToEnv) {
			return;
		}
		cloningToEnv = true;
		try {
			if (editor.isDirty) {
				await editor.save();
			}
			const current = editor.draft ?? active;
			const { updatedSource } = await cloneIssueToEnvironment(
				adapter,
				current.issue,
				current.sourcePath,
				envId,
				targetEnvId,
				cfg
			);
			if (mode.mode === 'remote' && mode.commitQueue.active) {
				await mode.commitQueue.flushNow(
					`chore(quill.md): link issue to environment ${targetEnvId} [skip ci]`
				);
			}
			await issues.load();
			await editor.open(brandIssueId(updatedSource.issue.id));
			const nextGroup = updatedSource.issue.customFields.sync_group;
			if (typeof nextGroup === 'string') {
				linkedSiblings = await findLinkedSiblings(adapter, nextGroup, envId, cfg);
			}
		} finally {
			cloningToEnv = false;
		}
	}

	function openSiblingInEnv(sibling: LinkedSiblingSummary): void {
		if (!environment) return;
		environment.setActiveEnv(sibling.envId, { openIssueId: sibling.issueId });
	}

	const template = $derived(
		active ? (templates.byType.get(active.issue.fields.issueType) ?? null) : null
	);

	/** The header suppresses its own title input when the template declares one. */
	const templateHasTitleField = $derived(
		template ? template.fields.some((f) => f.key === 'title') : false
	);

	const idBadge = $derived(active ? formatBasicIssueId(active.issue.id, basicIds, true) : '');
	const status = $derived(
		config.config?.statuses.find((s) => s.id === active?.issue.fields.status)
	);
	const assignee = $derived(
		config.config?.users.find((u) => u.id === active?.issue.fields.assignee)
	);
	const peers = $derived(
		editor.collabPresence?.peers.filter((peer) => peer.clientId !== editor.awareness?.clientID) ??
			[]
	);

	const sections = $derived(active ? active.issue.sections : []);

	const activeSectionName = $derived(
		_userSection && sections.some((s) => s.name === _userSection)
			? _userSection
			: (sections[0]?.name ?? null)
	);

	const activeSection = $derived(
		sections.find((s) => s.name === activeSectionName) ?? sections[0] ?? null
	);
	const sectionYText = $derived(
		activeSection ? editor.getSectionYText(activeSection.name) : undefined
	);

	const sectionNav = $derived(sections.map((s) => ({ id: s.name, label: s.name })));

	const isRemote = $derived(mode.mode === 'remote');
	/**
	 * The remote commit queue surfaces deferred conflicts as `lastError`.
	 * Render an Alert inside the panel so the user does not have to
	 * close the editor and look at the toolbar to learn the save
	 * failed. The toolbar also renders the same error.
	 */
	const queueError = $derived(isRemote ? mode.commitQueue.lastError : null);
	const isRemoteError = $derived(queueError !== null && isAnyRemoteError(queueError));
	const localConflictError = $derived(
		editor.activeId !== null
			? (issues.errors.get(editor.activeId)?.find((e) => e.field === 'conflict') ?? null)
			: null
	);

	const tabList = $derived([
		{ id: 'form' as TabId, label: t('editor.tabs.form') },
		{ id: 'write' as TabId, label: t('editor.tabs.write') },
		{ id: 'preview' as TabId, label: t('editor.tabs.preview') }
	]);

	const isReadOnly = $derived(mode.isReadOnly);
	const isSharedDraft = $derived(Boolean(editor.awareness?.getLocalState()?.user));
	const canSave = $derived(!isReadOnly && editor.isDirty && editor.errors.length === 0);
	const canDiscard = $derived(editor.isDirty);

	$effect(() => {
		const awareness = editor.awareness;
		if (!awareness?.getLocalState()?.user || !focusedField) return;
		awareness.setLocalStateField('activeField', focusedField);
		return () => awareness.setLocalStateField('activeField', null);
	});

	function setTab(id: string): void {
		activeTab = id as TabId;
	}
	function setActiveSection(id: string): void {
		_userSection = id;
	}
	function save(): void {
		void editor.save();
	}
	function discard(): void {
		editor.discard();
	}
	function close(): void {
		editor.close();
	}
	function exportCurrent(): void {
		if (!active) return;
		ui.openExport({ type: 'issues', data: [active.issue] });
	}
	async function pullToRefresh(): Promise<void> {
		// Open the PAT prompt via a "soft" refresh: we re-trigger the
		// toolbar's Refresh handler by navigating away and back, but the
		// simpler path is to just show the alert and let the user click
		// Refresh in the toolbar (which mounts the PAT prompt). Keep
		// this stub for future expansion (e.g. an inline PAT input).
		void close();
	}

	/** ESC closes the panel while it is open. */
	$effect(() => {
		if (editor.activeId === null) return;
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === 'Escape') {
				e.preventDefault();
				editor.close();
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});
</script>

{#snippet fieldPresence(field: SharedField)}
	{#each peers.filter((peer) => peer.activeField === field) as peer (peer.clientId)}
		<span
			class="field-peer inline-flex max-w-32 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold"
			style:--peer-color={peer.color}
			title={peer.name}
		>
			<MousePointer2 class="size-3 shrink-0" aria-hidden="true" />
			<span class="truncate">{peer.name}</span>
		</span>
	{/each}
{/snippet}

{#snippet metadataSelect(
	field: SharedField,
	value: string,
	name: string,
	options: ReadonlyArray<{ id: string; name: string }>
)}
	<span
		class="metadata-select relative inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-full font-semibold wrap-anywhere sm:min-h-0"
	>
		{#if field === 'status'}<span
				class="size-1.5 shrink-0 rounded-full bg-current"
				aria-hidden="true"
			></span>{/if}
		<span aria-hidden={!isReadOnly && options.length > 0 ? 'true' : undefined}>{name}</span>
		{#if !isReadOnly && options.length > 0}
			<ChevronDown class="size-3.5 shrink-0" aria-hidden="true" />
			<select
				id={'editor-meta-' + field}
				class="absolute inset-0 size-full cursor-pointer text-base opacity-0 sm:text-sm"
				{value}
				onfocus={() => (focusedField = field)}
				onblur={() => (focusedField = null)}
				onchange={(e) => editor.patchField(field, e.currentTarget.value || null)}
			>
				{#if field === 'assignee'}
					<option value="">{t('formFields.assigneePlaceholder')}</option>
				{/if}
				{#if value && !options.some((option) => option.id === value)}
					<option {value}>{name}</option>
				{/if}
				{#each options as option (option.id)}
					<option value={option.id}>{option.name}</option>
				{/each}
			</select>
		{/if}
	</span>
{/snippet}

{#if active}
	<aside
		class="fixed inset-y-0 right-0 z-40 flex h-dvh w-[44rem] max-w-full flex-col overscroll-contain border-l-0 border-border bg-background shadow-xl sm:border-l"
		aria-labelledby="editor-issue-title"
		data-testid="editor-panel"
	>
		<header
			class="shrink-0 border-b border-border bg-surface px-4 pt-3 sm:px-6 sm:pt-4"
			data-testid="editor-panel-header"
		>
			<div class="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1">
				<span class="mr-auto font-mono text-xs text-muted-foreground tabular-nums sm:text-sm"
					>#{idBadge}</span
				>
				{#if config.config?.collaboration?.enabled}
					{@const connLabel =
						editor.connectionState === 'connected'
							? t('collab.statusConnected')
							: editor.connectionState === 'connecting'
								? t('collab.statusConnecting')
								: t('collab.statusDisconnected')}
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
						title={config.config.collaboration.server_url ?? ''}
						data-testid="editor-collab-status"
					>
						<span
							class="h-2 w-2 rounded-full {editor.connectionState === 'connected'
								? 'bg-success'
								: editor.connectionState === 'connecting'
									? 'animate-pulse bg-warning'
									: 'bg-error'}"
							aria-hidden="true"
						></span>
						<span>{connLabel}</span>
					</span>
				{/if}
				{#if editor.collabPresence}
					<PresenceBar presence={editor.collabPresence} />
				{/if}
				<div class="flex items-center gap-1">
					<IconButton
						label={t('common.export')}
						onclick={exportCurrent}
						class="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
						data-testid="editor-panel-export"
					>
						<Download class="size-4" aria-hidden="true" />
					</IconButton>
					<IconButton
						label={t(
							isSharedDraft && editor.isDirty ? 'editor.leaveSharedDraft' : 'editor.closeAria'
						)}
						onclick={close}
						class="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
						data-testid="editor-panel-close"
					>
						<X class="size-4" aria-hidden="true" />
					</IconButton>
				</div>
			</div>
			{#if !templateHasTitleField}
				<h2 id="editor-issue-title" class="sr-only">
					{active.issue.fields.title || t('editor.titleAria')}
				</h2>
				<Input
					value={active.issue.fields.title}
					aria-label={t('editor.titleAria')}
					oninput={(e) => editor.patchField('title', (e.currentTarget as HTMLInputElement).value)}
					class="h-auto border-transparent bg-transparent px-0 py-1 font-display text-2xl leading-tight font-semibold tracking-tight sm:text-3xl"
					disabled={isReadOnly}
				/>
			{:else}
				<h2
					id="editor-issue-title"
					class="mt-1 font-display text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl"
				>
					{active.issue.fields.title || t('editor.titleAria')}
				</h2>
			{/if}
			<dl class="mt-2 mb-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm sm:mt-3 sm:mb-3">
				<div class="flex min-w-0 items-baseline gap-2">
					<dt class="text-muted-foreground">
						<label for="editor-meta-status">{t('editor.status')}</label>
					</dt>
					<dd class="flex min-w-0 flex-wrap items-center gap-1.5" data-testid="editor-status">
						<span
							class="status-pill min-w-0 rounded-full"
							style:--status-color={status?.color ?? 'var(--primary)'}
						>
							{@render metadataSelect(
								'status',
								active.issue.fields.status,
								status?.name ?? active.issue.fields.status,
								config.config?.statuses ?? []
							)}
						</span>
						{@render fieldPresence('status')}
					</dd>
				</div>
				<div class="flex min-w-0 items-baseline gap-2">
					<dt class="text-muted-foreground">
						<label for="editor-meta-assignee">{t('editor.assignee')}</label>
					</dt>
					<dd class="flex min-w-0 flex-wrap items-center gap-1.5" data-testid="editor-assignee">
						{@render metadataSelect(
							'assignee',
							active.issue.fields.assignee ?? '',
							assignee?.name ?? active.issue.fields.assignee ?? t('formFields.assigneePlaceholder'),
							config.config?.users ?? []
						)}
						{@render fieldPresence('assignee')}
					</dd>
				</div>
			</dl>
			<Tabs tabs={tabList} value={activeTab} onchange={setTab} />
		</header>

		{#if editor.collabPresence && editor.collabPresence.peerCount > 0}
			<PresenceCursors />
		{/if}

		{#if environment?.enabled && active}
			<div
				class="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-4 py-2 text-xs sm:px-7"
				data-testid="editor-linked-environments"
			>
				<span class="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
					<Layers class="h-3.5 w-3.5" aria-hidden="true" />
					{t('environments.linked.heading')}:
				</span>

				{#if linkedSiblings.length > 0}
					{#each linkedSiblings as sib (sib.envId + ':' + sib.issueId)}
						<button
							type="button"
							class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted"
							onclick={() => openSiblingInEnv(sib)}
							title={t('environments.linked.openInEnv', { env: sib.envName })}
							data-testid="editor-linked-sibling-{sib.envId}"
						>
							<span class="font-semibold">{sib.envName}</span>
							<span class="opacity-60">·</span>
							<span class="text-muted-foreground">{sib.status}</span>
						</button>
					{/each}
				{:else}
					<span class="text-muted-foreground">{t('environments.linked.empty')}</span>
				{/if}

				{#if !mode.isReadOnly && unlinkedEnvironments.length > 0}
					<select
						class="ml-auto min-h-11 rounded-md border border-border bg-background px-2 py-1 text-base font-medium text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:min-h-0 sm:text-[11px]"
						disabled={cloningToEnv}
						aria-label={t('environments.linked.cloneTo')}
						onchange={(e) => {
							const val = e.currentTarget.value;
							e.currentTarget.value = '';
							if (val) void handleCloneToEnv(val);
						}}
						data-testid="editor-clone-to-env"
					>
						<option value="">
							{cloningToEnv ? t('environments.linked.cloning') : t('environments.linked.cloneTo')}
						</option>
						{#each unlinkedEnvironments as env (env.id)}
							<option value={env.id}>{env.name} ({env.path})</option>
						{/each}
					</select>
				{/if}
			</div>
		{/if}

		{#if editor.integrityWarning}
			<div class="px-2 pt-2" data-testid="editor-panel-integrity-warning">
				<Alert variant="warning">
					{t('integrity.editorWarning')}
				</Alert>
			</div>
		{/if}

		{#if editor.remoteUnsavedEdits}
			<div class="px-2 pt-2" data-testid="editor-panel-remote-unsaved-edits">
				<Alert variant="info">
					{t('editor.remoteUnsavedEditsWarning')}
				</Alert>
			</div>
		{/if}

		{#if isRemoteError && queueError}
			<div class="px-2 pt-2" data-testid="editor-panel-remote-conflict">
				<Alert variant="error">
					{queueError.message}
					<Button variant="secondary" size="sm" class="ml-2" onclick={pullToRefresh}>
						{t('common.refresh')}
					</Button>
				</Alert>
			</div>
		{/if}

		{#if localConflictError}
			<div class="px-2 pt-2" data-testid="editor-panel-local-conflict">
				<Alert variant="error">
					{t('conflict.localModifiedError')}
					<Button
						variant="secondary"
						size="sm"
						class="ml-2"
						onclick={async () => {
							const id = editor.activeId;
							await issues.load();
							if (id) {
								editor.discard();
								await editor.open(id);
							}
						}}
					>
						{t('common.refresh')}
					</Button>
				</Alert>
			</div>
		{/if}

		<div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-7 sm:py-5">
			{#if activeTab === 'form'}
				<FormFields />
			{:else}
				{#if sectionNav.length === 1}
					<h3 class="mb-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
						{sectionNav[0]?.label}
					</h3>
				{:else if sectionNav.length > 1}
					<div
						class="mb-4 flex flex-wrap gap-1 border-b border-border pb-2"
						role="tablist"
						aria-label={t('editor.sectionsAria')}
						data-testid="editor-section-nav"
					>
						{#each sectionNav as sec (sec.id)}
							{@const isOn = sec.id === activeSectionName}
							<button
								type="button"
								role="tab"
								aria-selected={isOn}
								class="min-h-11 rounded-md px-3 py-1.5 text-xs font-semibold tracking-wider uppercase transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none focus-visible:ring-inset sm:min-h-0 {isOn
									? 'bg-foreground text-background'
									: 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground'}"
								onclick={() => setActiveSection(sec.id)}
							>
								{sec.label}
							</button>
						{/each}
					</div>
				{/if}

				{#if activeTab === 'write'}
					{#if activeSection}
						{#key editor.activeId + '-' + activeSection.name + '-' + (sectionYText !== undefined)}
							<CodeMirrorEditor
								label={activeSection.name}
								value={activeSection.markdown}
								ytext={sectionYText}
								awareness={editor.awareness ?? undefined}
								onchange={(newValue) => editor.patchSection(activeSection.name, newValue)}
								class="min-h-56 rounded-xl border border-border bg-surface p-3 shadow-soft focus-within:border-primary/60 sm:min-h-72 sm:p-4"
								readonly={isReadOnly}
							/>
						{/key}
					{:else}
						<p class="text-sm opacity-60">{t('editor.noSectionsEdit')}</p>
					{/if}
				{:else}
					{#if activeSection}
						<MarkdownPreview markdown={activeSection.markdown} />
					{:else}
						<p class="text-sm opacity-60">{t('editor.noSectionsPreview')}</p>
					{/if}
				{/if}
			{/if}
		</div>

		<footer
			class="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-surface px-4 py-3 sm:gap-3 sm:px-7"
			data-testid="editor-panel-footer"
		>
			<Tooltip text={t('editor.deleteTooltip') ?? 'Delete this issue'} position="top">
				<Button
					variant="ghost"
					size="sm"
					class="min-h-11 text-error hover:bg-error/10 hover:text-error sm:min-h-0"
					onclick={() => {
						if (editor.activeId !== null) {
							const id = editor.activeId;
							editor.close();
							void issues.remove(id);
						}
					}}
					data-testid="editor-panel-delete"
					disabled={isReadOnly}
				>
					{t('common.delete') ?? 'Delete'}
				</Button>
			</Tooltip>
			<Button
				variant="primary"
				size="sm"
				class="min-h-11 sm:min-h-0"
				disabled={!canSave}
				onclick={save}
				data-testid="editor-panel-save"
			>
				{t('common.save')}
			</Button>
			{#if !isSharedDraft}
				<Button
					variant="ghost"
					size="sm"
					class="min-h-11 sm:min-h-0"
					disabled={!canDiscard}
					onclick={discard}
					data-testid="editor-panel-discard"
				>
					{t('common.discard')}
				</Button>
			{/if}

			{#if editor.errors.length > 0}
				<Tooltip
					text={editor.errors.map((e) => e.message).join('\n')}
					position="top"
					class="ml-auto"
				>
					<span class="cursor-help text-xs text-error" data-testid="editor-panel-error-count">
						{t('common.validationErrors', { n: editor.errors.length })}
					</span>
				</Tooltip>
			{:else if editor.isDirty}
				<span class="ml-auto text-xs text-muted-foreground">
					{t(isSharedDraft ? 'editor.sharedUnsaved' : 'editor.unsaved')}
				</span>
			{/if}

			<span class="hidden sm:contents">
				<Button variant="ghost" size="sm" onclick={close} data-testid="editor-panel-footer-close">
					{t(isSharedDraft && editor.isDirty ? 'editor.leaveSharedDraft' : 'editor.footerClose')}
				</Button>
			</span>
		</footer>
	</aside>
{/if}

<style>
	.status-pill {
		background: color-mix(in srgb, var(--status-color) 22%, var(--surface));
		color: color-mix(in srgb, var(--status-color) 27%, var(--foreground));
	}

	.metadata-select {
		padding: 0.25rem 0.625rem;
	}

	.metadata-select:has(select):hover {
		background: color-mix(in srgb, currentColor 8%, transparent);
	}

	.metadata-select:has(select:focus-visible) {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	.field-peer {
		background: color-mix(in srgb, var(--peer-color, var(--primary)) 55%, black);
		color: white;
	}
</style>
