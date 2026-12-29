<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import X from '@lucide/svelte/icons/x';
	import { getStores } from '$lib/state';
	import {
		getSelectedAssignees,
		UNASSIGNED_ASSIGNEE,
		type FilterState
	} from '$lib/state/filter.svelte';
	import { readSessionMeta } from '$lib/state/pat-storage';
	import { findIssueStatus } from '$lib/services/issue-view-filter';
	import { t } from '$lib/ui/strings';
	import AssigneeFilterPopover from './AssigneeFilterPopover.svelte';

	const CURRENT_USER_STORAGE_KEY = 'quill.md.currentUserId';
	const COLLAB_NAME_STORAGE_KEY = 'quill.md.collabName';
	const POPOVER_AUTO = 'auto' as const;
	const CLOSEDBY_ANY = 'any' as const;

	function readStorage(key: string): string | null {
		if (typeof localStorage === 'undefined') return null;
		try {
			const value = localStorage.getItem(key)?.trim();
			return value ? value : null;
		} catch {
			return null;
		}
	}

	function writeStorage(key: string, value: string): void {
		if (typeof localStorage === 'undefined') return;
		try {
			localStorage.setItem(key, value);
		} catch {
			// Best effort — storage may be unavailable in private contexts.
		}
	}

	function createSafariBackdropDismiss(onDismiss: () => void) {
		let pointerDownOutside = false;
		function isOutside(dialog: HTMLDialogElement, event: PointerEvent): boolean {
			const rect = dialog.getBoundingClientRect();
			return (
				event.clientX < rect.left ||
				event.clientX > rect.right ||
				event.clientY < rect.top ||
				event.clientY > rect.bottom
			);
		}
		return {
			onpointerdown(event: PointerEvent) {
				if ('closedBy' in HTMLDialogElement.prototype) return;
				const dialog = event.currentTarget as HTMLDialogElement;
				pointerDownOutside = event.target === dialog && isOutside(dialog, event);
			},
			onpointerup(event: PointerEvent) {
				if ('closedBy' in HTMLDialogElement.prototype) return;
				const dialog = event.currentTarget as HTMLDialogElement;
				if (pointerDownOutside && event.target === dialog && isOutside(dialog, event)) {
					onDismiss();
				}
				pointerDownOutside = false;
			}
		};
	}

	let { compact = false }: { compact?: boolean } = $props();
	const { config, templates, issues, filter, view } = getStores();
	const isMobile = new MediaQuery('(width < 48rem)');

	const uid = $props.id();
	const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '');
	const panelId = `${uid}-filters-panel`;
	const filtersHeadingId = `${uid}-filters-heading`;
	const assigneeLabelId = `${uid}-assignee-label`;
	const identityDialogId = `${uid}-identity-picker`;
	const identityHeadingId = `${uid}-identity-heading`;
	const filtersAnchorName = `--filters-trigger-${safeUid}`;
	const identityAnchorName = `--identity-trigger-${safeUid}`;

	let filtersOpen = $state(false);
	let assigneePopoverOpen = $state(false);
	let identityPickerOpen = $state(false);
	let identitySearch = $state('');
	let savedUserId = $state<string | null>(readStorage(CURRENT_USER_STORAGE_KEY));

	let filtersDialogEl = $state<HTMLDialogElement | null>(null);
	let identityDialogEl = $state<HTMLDialogElement | null>(null);
	let myIssuesTriggerEl = $state<HTMLButtonElement | null>(null);
	let identitySearchInputEl = $state<HTMLInputElement | null>(null);

	const statuses = $derived(config.config?.statuses ?? []);
	const status = $derived(
		findIssueStatus(statuses, filter.filter.status ?? '')?.id ?? filter.filter.status ?? ''
	);
	const canGroup = $derived(['list', 'kanban', 'gantt', 'graph'].includes(view.view));
	const isGraph = $derived(view.view === 'graph');
	const types = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from repository data.
		const names = new Map(templates.templates.map(({ id, name }) => [id, name]));
		for (const { issue } of issues.byId.values()) {
			if (!names.has(issue.fields.issueType))
				names.set(issue.fields.issueType, issue.fields.issueType);
		}
		return Array.from(names, ([id, name]) => ({ id, name }));
	});
	const assigneeStats = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from repository data.
		const names = new Map(config.config?.users?.map(({ id, name }) => [id, name]));
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from repository data.
		const counts = new Map<string, number>();
		let unassignedCount = 0;

		for (const { issue } of issues.byId.values()) {
			const id = issue.fields.assignee?.trim() ?? '';
			if (!id) {
				unassignedCount += 1;
				continue;
			}
			if (!names.has(id)) names.set(id, id);
			counts.set(id, (counts.get(id) ?? 0) + 1);
		}

		const list = Array.from(names, ([id, name]) => ({
			id,
			name,
			count: counts.get(id) ?? 0
		})).sort((a, b) => a.name.localeCompare(b.name));

		return { list, unassignedCount };
	});
	const assignees = $derived(assigneeStats.list);
	const unassignedCount = $derived(assigneeStats.unassignedCount);
	const filteredIdentityAssignees = $derived.by(() => {
		const needle = identitySearch.trim().toLowerCase();
		if (!needle) return assignees;
		return assignees.filter(
			(user) => user.name.toLowerCase().includes(needle) || user.id.toLowerCase().includes(needle)
		);
	});
	const selectedAssignees = $derived(getSelectedAssignees(filter.filter));
	const currentUserId = $derived.by(() => {
		if (savedUserId) {
			const exact = assignees.find((entry) => entry.id === savedUserId);
			if (exact) return exact.id;
			const savedLower = savedUserId.toLowerCase();
			const loose = assignees.find(
				(entry) => entry.id.toLowerCase() === savedLower || entry.name.toLowerCase() === savedLower
			);
			if (loose) return loose.id;
		}
		const sessionMeta = readSessionMeta();
		const candidates = [
			readStorage(COLLAB_NAME_STORAGE_KEY),
			sessionMeta?.authorLogin,
			sessionMeta?.displayName
		];
		for (const raw of candidates) {
			const needle = raw?.trim().toLowerCase();
			if (!needle) continue;
			const match = assignees.find(
				(entry) => entry.id.toLowerCase() === needle || entry.name.toLowerCase() === needle
			);
			if (match) return match.id;
		}
		return null;
	});
	const isMyIssuesActive = $derived(
		Boolean(
			currentUserId && selectedAssignees.length === 1 && selectedAssignees[0] === currentUserId
		)
	);
	const sprints = $derived(
		Array.from(issues.byId.values())
			.filter(({ issue }) => issue.fields.issueType === 'sprint')
			.map(({ issue }) => ({ id: issue.id, name: issue.fields.title }))
	);
	const completion = $derived([
		{ id: 'open', name: t('filter.statusCategoryOpen') },
		{ id: 'closed', name: t('filter.statusCategoryClosed') }
	]);
	const groups = $derived([
		{ id: 'none', name: t('filter.flat') },
		{ id: 'sprint', name: t('filter.groupBySprint') },
		{ id: 'epic', name: t('filter.groupByEpic') }
	]);
	function nameFor(options: readonly { id: string; name: string }[], id: string): string {
		return options.find((option) => option.id === id)?.name ?? id;
	}
	type Chip = { id: string; key: keyof FilterState; value?: string; text: string };
	const active = $derived.by(() => {
		const state = filter.filter;
		const chips: Chip[] = [];
		if (state.q)
			chips.push({
				id: 'q',
				key: 'q',
				text: t('filter.chip', { label: t('filter.searchLabel'), value: state.q })
			});
		if (state.status)
			chips.push({
				id: 'status',
				key: 'status',
				text: t('filter.chip', { label: t('filter.statusLabel'), value: nameFor(statuses, status) })
			});
		if (state.type)
			chips.push({
				id: 'type',
				key: 'type',
				text: t('filter.chip', { label: t('filter.typeLabel'), value: nameFor(types, state.type) })
			});
		for (const assigneeId of selectedAssignees) {
			chips.push({
				id: `assignee:${assigneeId}`,
				key: 'assignee',
				value: assigneeId,
				text: t('filter.chip', {
					label: t('filter.assigneeLabel'),
					value:
						assigneeId === UNASSIGNED_ASSIGNEE
							? t('filter.unassigned')
							: nameFor(assignees, assigneeId)
				})
			});
		}
		if (state.statusCategory && state.statusCategory !== 'all')
			chips.push({
				id: 'statusCategory',
				key: 'statusCategory',
				text: t('filter.chip', {
					label: t('filter.statusCategoryLabel'),
					value: nameFor(completion, state.statusCategory)
				})
			});
		if (state.sprintId)
			chips.push({
				id: 'sprintId',
				key: 'sprintId',
				text: t('filter.chip', {
					label: t('filter.sprintLabel'),
					value: nameFor(sprints, state.sprintId)
				})
			});
		if (state.label)
			chips.push({
				id: 'label',
				key: 'label',
				text: t('filter.chip', { label: t('filter.labelLabel'), value: state.label })
			});
		for (const key of ['creationDate', 'updatedDate'] as const) {
			const range = state[key];
			if (range)
				chips.push({
					id: key,
					key,
					text: t('filter.dateChip', {
						label: t(key === 'creationDate' ? 'filter.createdLabel' : 'filter.updatedLabel'),
						from: range.from ?? '…',
						to: range.to ?? '…'
					})
				});
		}
		return isGraph
			? chips.filter(({ key }) => ['q', 'status', 'type', 'sprintId'].includes(key))
			: chips;
	});
	const extraCount = $derived(active.filter(({ key }) => key !== 'q' && key !== 'status').length);

	function syncDialog(el: HTMLDialogElement | null, isOpen: boolean, mobile: boolean): void {
		if (!el) return;
		const popoverOpen = el.matches(':popover-open');
		if (isOpen) {
			if (mobile) {
				if (popoverOpen) {
					try {
						el.hidePopover();
					} catch {
						// Ignore if popover attribute was already removed during viewport change.
					}
				}
				if (!el.open) el.showModal();
			} else {
				if (el.open && !popoverOpen) el.close();
				if (!el.matches(':popover-open')) el.showPopover();
			}
		} else {
			if (popoverOpen) {
				try {
					el.hidePopover();
				} catch {
					// Ignore if popover is already closed.
				}
			}
			if (el.open) el.close();
		}
	}

	$effect(() => {
		syncDialog(filtersDialogEl, filtersOpen, isMobile.current);
		if (!filtersOpen) {
			assigneePopoverOpen = false;
		}
	});

	$effect(() => {
		syncDialog(identityDialogEl, identityPickerOpen, isMobile.current);
		if (identityPickerOpen) {
			queueMicrotask(() => {
				identitySearchInputEl?.focus();
			});
		} else {
			identitySearch = '';
		}
	});

	const filtersBackdrop = createSafariBackdropDismiss(() => {
		filtersOpen = false;
	});
	const identityBackdrop = createSafariBackdropDismiss(() => {
		identityPickerOpen = false;
	});

	function handleFiltersToggle(event: ToggleEvent): void {
		filtersOpen = event.newState === 'open';
	}

	function handleFiltersClose(): void {
		filtersOpen = false;
	}

	function handleIdentityToggle(event: ToggleEvent): void {
		identityPickerOpen = event.newState === 'open';
	}

	function handleIdentityClose(): void {
		identityPickerOpen = false;
	}

	function handleFiltersTriggerClick(): void {
		// On desktop, native popovertarget handles toggle + light-dismiss without double-toggling.
		if (!isMobile.current) return;
		identityPickerOpen = false;
		filtersOpen = !filtersOpen;
	}

	function handleMyIssuesClick(): void {
		if (currentUserId) {
			filter.set({ assignees: isMyIssuesActive ? [] : [currentUserId] });
			return;
		}
		// On desktop, native popovertarget handles toggle + light-dismiss cleanly.
		if (!isMobile.current) return;
		filtersOpen = false;
		identityPickerOpen = !identityPickerOpen;
	}

	function select(key: keyof FilterState, value: string): void {
		const patch = { [key]: value || undefined };
		// Completion and exact status are alternative ways to narrow workflow state.
		if (key === 'status') filter.set({ ...patch, statusCategory: undefined });
		else if (key === 'statusCategory') filter.set({ ...patch, status: undefined });
		else filter.set(patch);
	}

	function handleAssigneesChange(next: string[]): void {
		filter.set({ assignees: next });
	}

	function handleSetCurrentUser(userId: string): void {
		writeStorage(CURRENT_USER_STORAGE_KEY, userId);
		savedUserId = userId;
	}

	function pickIdentity(userId: string): void {
		writeStorage(CURRENT_USER_STORAGE_KEY, userId);
		savedUserId = userId;
		filter.set({ assignees: [userId] });
		identityPickerOpen = false;
		queueMicrotask(() => {
			myIssuesTriggerEl?.focus();
		});
	}

	function remove(chip: Chip): void {
		if (chip.key === 'assignee' && chip.value !== undefined) {
			filter.set({ assignees: selectedAssignees.filter((id) => id !== chip.value) });
			return;
		}
		if (chip.key === 'creationDate' || chip.key === 'updatedDate') {
			const params = filter.serialize();
			const prefix = chip.key === 'creationDate' ? 'created' : 'updated';
			params.delete(prefix + '_from');
			params.delete(prefix + '_to');
			filter.parse(params);
		} else filter.set({ [chip.key]: undefined });
	}

	function reset(): void {
		const groupBy = filter.filter.groupBy;
		filter.clear();
		if (groupBy) filter.set({ groupBy });
	}

	const sheetAttrs = $derived(
		isMobile.current ? ({ closedby: CLOSEDBY_ANY } as Record<string, string>) : {}
	);
</script>

<div class="filters" class:compact data-testid="workspace-filters">
	<div class="primary-bar">
		<label class="search-field">
			<span class="field-label">{t('filter.searchLabel')}</span>
			<span class="search-input">
				<Search size={16} aria-hidden="true" />
				<input
					type="search"
					value={filter.filter.q ?? ''}
					placeholder={t(isGraph ? 'filter.graphSearchPlaceholder' : 'filter.searchPlaceholder')}
					oninput={(event) => filter.set({ q: event.currentTarget.value || undefined })}
				/>
			</span>
		</label>

		<div class="bar-controls">
			{@render selector(
				'status',
				t('filter.statusLabel'),
				status,
				statuses,
				t('filter.allStatuses')
			)}
			<button
				type="button"
				class="control disclosure"
				class:has-active={extraCount > 0}
				style={`anchor-name: ${filtersAnchorName};`}
				popovertarget={isMobile.current ? undefined : panelId}
				aria-expanded={filtersOpen}
				aria-controls={panelId}
				data-testid="filter-trigger"
				onclick={handleFiltersTriggerClick}
			>
				<SlidersHorizontal size={16} aria-hidden="true" />
				<span>{t('filter.moreFilters')}</span>
				{#if extraCount}<span class="filter-count">{extraCount}</span>{/if}
				<ChevronDown size={15} class="disclosure-chevron" aria-hidden="true" />
			</button>
			{#if !isGraph && assignees.length > 0}
				<button
					type="button"
					class="control my-issues-btn"
					class:active={isMyIssuesActive}
					bind:this={myIssuesTriggerEl}
					style={`anchor-name: ${identityAnchorName};`}
					popovertarget={!isMobile.current && !currentUserId ? identityDialogId : undefined}
					aria-pressed={currentUserId ? isMyIssuesActive : undefined}
					aria-expanded={!currentUserId ? identityPickerOpen : undefined}
					aria-controls={!currentUserId ? identityDialogId : undefined}
					data-testid="filter-my-issues"
					onclick={handleMyIssuesClick}
				>
					<UserCheck size={16} aria-hidden="true" />
					<span>{t('filter.myIssues')}</span>
				</button>
			{/if}
		</div>

		{#if canGroup}
			<div class="view-options">
				{@render selector(
					'groupBy',
					t('filter.viewLevel'),
					filter.filter.groupBy ?? 'none',
					groups
				)}
			</div>
		{/if}
	</div>

	{#if active.length}
		<div class="active-filters" role="group" aria-label={t('filter.activeLabel')}>
			{#each active as chip (chip.id)}
				<button
					type="button"
					class="filter-chip"
					aria-label={t('filter.remove', { name: chip.text })}
					onclick={() => remove(chip)}
				>
					<span>{chip.text}</span><X size={14} aria-hidden="true" />
				</button>
			{/each}
			<button type="button" class="reset-filters" onclick={reset}>{t('filter.clearButton')}</button>
		</div>
	{/if}

	<dialog
		bind:this={filtersDialogEl}
		id={panelId}
		class="filter-dialog"
		class:is-sheet={isMobile.current}
		class:is-popover={!isMobile.current}
		style={!isMobile.current ? `position-anchor: ${filtersAnchorName};` : undefined}
		popover={isMobile.current ? undefined : POPOVER_AUTO}
		{...sheetAttrs}
		aria-labelledby={filtersHeadingId}
		data-testid="filter-overlay"
		ontoggle={handleFiltersToggle}
		onclose={handleFiltersClose}
		onpointerdown={filtersBackdrop.onpointerdown}
		onpointerup={filtersBackdrop.onpointerup}
	>
		<div class="dialog-header">
			<div class="dialog-title-group">
				<h2 id={filtersHeadingId} class="dialog-title">{t('filter.moreFilters')}</h2>
				{#if extraCount > 0}
					<span class="filter-count">{extraCount}</span>
				{/if}
			</div>
			<button
				type="button"
				class="dialog-close"
				aria-label={t('filter.closeFiltersAria')}
				data-testid="filter-overlay-close"
				onclick={() => (filtersOpen = false)}
			>
				<X size={18} aria-hidden="true" />
			</button>
		</div>

		<div class="dialog-body">
			<p class="filter-help">{t('filter.help')}</p>
			<div class="extra-fields">
				{@render selector(
					'type',
					t('filter.typeLabel'),
					filter.filter.type ?? '',
					types,
					t('filter.allTypes')
				)}
				{#if !isGraph}
					{@render selector(
						'statusCategory',
						t('filter.statusCategoryLabel'),
						filter.filter.statusCategory === 'all' ? '' : (filter.filter.statusCategory ?? ''),
						completion,
						t('common.all')
					)}
				{/if}
				{@render selector(
					'sprintId',
					t('filter.sprintLabel'),
					filter.filter.sprintId ?? '',
					sprints,
					t('filter.allSprints')
				)}
				{#if !isGraph}
					<div class="assignee-field">
						<span id={assigneeLabelId} class="field-label">{t('filter.assigneeLabel')}</span>
						<AssigneeFilterPopover
							{assignees}
							{unassignedCount}
							selected={selectedAssignees}
							{currentUserId}
							labelledBy={assigneeLabelId}
							bind:open={assigneePopoverOpen}
							onChange={handleAssigneesChange}
							onSetCurrentUser={handleSetCurrentUser}
						/>
					</div>
				{/if}
			</div>
		</div>

		<div class="dialog-footer">
			<button type="button" class="footer-secondary" disabled={active.length === 0} onclick={reset}>
				{t('common.clear')}
			</button>
			<button
				type="button"
				class="footer-primary"
				data-testid="filter-overlay-done"
				onclick={() => (filtersOpen = false)}
			>
				{t('filter.done')}
			</button>
		</div>
	</dialog>

	{#if !isGraph && assignees.length > 0}
		<dialog
			bind:this={identityDialogEl}
			id={identityDialogId}
			class="filter-dialog identity-dialog"
			class:is-sheet={isMobile.current}
			class:is-popover={!isMobile.current}
			style={!isMobile.current ? `position-anchor: ${identityAnchorName};` : undefined}
			popover={isMobile.current ? undefined : POPOVER_AUTO}
			{...sheetAttrs}
			aria-labelledby={identityHeadingId}
			data-testid="my-issues-picker"
			ontoggle={handleIdentityToggle}
			onclose={handleIdentityClose}
			onpointerdown={identityBackdrop.onpointerdown}
			onpointerup={identityBackdrop.onpointerup}
		>
			<div class="dialog-header">
				<h2 id={identityHeadingId} class="dialog-title">{t('filter.pickMeTitle')}</h2>
				<button
					type="button"
					class="dialog-close"
					aria-label={t('filter.closeIdentityAria')}
					data-testid="identity-picker-close"
					onclick={() => (identityPickerOpen = false)}
				>
					<X size={18} aria-hidden="true" />
				</button>
			</div>

			<div class="dialog-body">
				<p class="filter-help">{t('filter.pickMeHint')}</p>
				<div class="identity-search">
					<Search size={14} aria-hidden="true" />
					<input
						type="search"
						bind:this={identitySearchInputEl}
						bind:value={identitySearch}
						aria-label={t('filter.assigneeSearchLabel')}
						placeholder={t('filter.assigneeSearchPlaceholder')}
						data-testid="identity-search-input"
					/>
				</div>
				<div class="identity-list" data-testid="identity-picker-list">
					{#each filteredIdentityAssignees as user (user.id)}
						<button
							type="button"
							class="identity-option"
							data-testid={`identity-option-${user.id}`}
							onclick={() => pickIdentity(user.id)}
						>
							<span class="identity-name">{user.name}</span>
							<span class="identity-count">{user.count}</span>
						</button>
					{:else}
						<p class="identity-empty">{t('filter.noMatchingAssignees')}</p>
					{/each}
				</div>
			</div>
		</dialog>
	{/if}
</div>

{#snippet selector(
	key: keyof FilterState,
	label: string,
	value: string,
	options: readonly { id: string; name: string }[],
	empty?: string
)}
	<label class="select-field">
		<span class="field-label">{label}</span>
		<select class="control" {value} onchange={(event) => select(key, event.currentTarget.value)}>
			{#if empty}<option value="">{empty}</option>{/if}
			{#if value && !options.some((option) => option.id === value)}<option {value}>{value}</option
				>{/if}
			{#each options as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
		</select>
	</label>
{/snippet}

<style>
	.filters {
		min-width: 0;
		display: grid;
		gap: 0.625rem;
	}
	.primary-bar {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.625rem;
		min-width: 0;
	}
	.bar-controls {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 0.5rem;
		min-width: 0;
	}
	label,
	.assignee-field {
		display: grid;
		min-width: 0;
		gap: 0.3125rem;
	}
	.field-label {
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--muted-foreground);
	}
	.search-input,
	.identity-search {
		position: relative;
		display: flex;
		align-items: center;
	}
	.search-input :global(svg),
	.identity-search :global(svg) {
		position: absolute;
		left: 0.75rem;
		color: var(--muted-foreground);
		pointer-events: none;
	}
	input,
	.control {
		width: 100%;
		min-width: 0;
		min-height: 2.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--foreground);
		font-size: 0.875rem;
		font-weight: 500;
	}
	input,
	select {
		font-size: 1rem;
	}
	input {
		padding: 0.5rem 0.75rem 0.5rem 2.25rem;
	}
	input::placeholder {
		color: var(--muted-foreground);
	}
	select {
		padding: 0.5rem;
	}
	button,
	input,
	select {
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}
	button {
		cursor: pointer;
	}
	button:hover:not(:disabled) {
		background: var(--muted);
	}
	button:focus-visible,
	input:focus-visible,
	select:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}
	.disclosure {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4375rem;
		padding: 0.5rem 0.75rem;
		white-space: nowrap;
	}
	.disclosure.has-active {
		border-color: var(--primary);
	}
	.disclosure :global(svg) {
		flex-shrink: 0;
	}
	.disclosure[aria-expanded='true'] :global(.disclosure-chevron) {
		transform: rotate(180deg);
	}
	.disclosure :global(.disclosure-chevron) {
		transition: transform var(--motion-fast) var(--ease-out);
	}
	.my-issues-btn {
		grid-column: 1 / -1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4375rem;
		padding: 0.5rem 0.75rem;
	}
	.my-issues-btn span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.my-issues-btn :global(svg) {
		flex-shrink: 0;
	}
	.my-issues-btn.active {
		border-color: var(--primary);
		background: var(--primary);
		color: var(--primary-foreground);
	}
	.my-issues-btn.active:hover {
		background: var(--primary);
		opacity: 0.92;
	}
	.filter-count {
		padding-inline: 0.375rem;
		border-radius: var(--radius-sm);
		background: var(--muted);
		color: var(--foreground);
		font-size: 0.75rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.view-options {
		display: flex;
		justify-content: end;
		min-width: 0;
	}
	.view-options .select-field {
		grid-template-columns: auto minmax(0, 10rem);
		align-items: center;
		gap: 0.5rem;
		max-width: 100%;
	}
	.active-filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.filter-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		max-width: 100%;
		min-height: 2.75rem;
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		color: var(--foreground);
		background: var(--surface);
		font-size: 0.8125rem;
		text-align: start;
	}
	.filter-chip span {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.filter-chip :global(svg) {
		flex-shrink: 0;
	}
	.reset-filters {
		min-height: 2.75rem;
		padding: 0.375rem 0.5rem;
		border-radius: var(--radius-sm);
		color: var(--foreground);
		background: transparent;
		font-size: 0.8125rem;
		font-weight: 500;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	/* ── Top-layer overlays & mobile bottom sheets ── */
	dialog.filter-dialog {
		padding: 0;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--foreground);
		box-shadow: var(--shadow-soft);
	}
	dialog.filter-dialog[open],
	dialog.filter-dialog:popover-open {
		display: flex;
		flex-direction: column;
	}
	dialog.filter-dialog:modal {
		overscroll-behavior: contain;
	}
	dialog.filter-dialog::backdrop {
		background: transparent;
		overflow: hidden;
		overscroll-behavior: contain;
	}
	dialog.filter-dialog:modal::backdrop {
		background: color-mix(in oklab, var(--foreground) 40%, transparent);
	}
	dialog.filter-dialog.is-popover {
		width: min(26rem, calc(100vw - 2rem));
		max-width: calc(100vw - 2rem);
		max-height: min(36rem, calc(100dvh - 4rem));
		border-radius: var(--radius-md);
		overflow: hidden;
	}
	dialog.filter-dialog.is-popover.identity-dialog {
		width: min(20rem, calc(100vw - 2rem));
	}
	@supports (position-area: block-end) {
		dialog.filter-dialog.is-popover {
			inset: auto;
			margin: 0;
			margin-block-start: 0.5rem;
			position-area: block-end span-inline-end;
			position-try-fallbacks:
				flip-block,
				flip-inline,
				flip-block flip-inline;
		}
	}
	@supports not (position-area: block-end) {
		dialog.filter-dialog.is-popover {
			margin: auto;
		}
	}
	dialog.filter-dialog.is-sheet {
		position: fixed;
		inset: auto 0 0 0;
		width: 100%;
		max-width: 100%;
		max-height: 85dvh;
		margin: 0;
		border-inline: none;
		border-bottom: none;
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		overflow: hidden;
	}
	.dialog-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
		flex-shrink: 0;
	}
	.dialog-title-group {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.dialog-title {
		margin: 0;
		font-size: 0.9375rem;
		font-weight: 600;
		color: var(--foreground);
	}
	.dialog-close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 2.75rem;
		min-height: 2.75rem;
		padding: 0;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--muted-foreground);
		flex-shrink: 0;
	}
	.dialog-close:hover {
		color: var(--foreground);
	}
	.dialog-body {
		display: grid;
		gap: 0.75rem;
		padding: 1rem;
		overflow-y: auto;
		overscroll-behavior: contain;
		min-height: 0;
		flex: 1;
	}
	.filter-help {
		margin: 0;
		font-size: 0.8125rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}
	.extra-fields {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.75rem;
	}
	.dialog-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border-top: 1px solid var(--border);
		flex-shrink: 0;
	}
	.footer-secondary,
	.footer-primary {
		min-height: 2.75rem;
		padding: 0.5rem 1rem;
		border-radius: var(--radius-sm);
		font-size: 0.875rem;
		font-weight: 500;
	}
	.footer-secondary {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--foreground);
	}
	.footer-secondary:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.footer-primary {
		border: 1px solid var(--primary);
		background: var(--primary);
		color: var(--primary-foreground);
	}
	.footer-primary:hover {
		background: var(--primary);
		opacity: 0.92;
	}

	/* ── Identity picker list ── */
	.identity-list {
		display: grid;
		gap: 0.25rem;
		max-height: 16rem;
		overflow-y: auto;
	}
	.identity-option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		width: 100%;
		min-width: 0;
		min-height: 2.75rem;
		padding: 0.5rem 0.625rem;
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--foreground);
		font-size: 0.875rem;
		font-weight: 500;
		text-align: start;
	}
	.identity-option:hover {
		background: var(--muted);
	}
	.identity-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.identity-count {
		flex-shrink: 0;
		padding: 0.125rem 0.4375rem;
		border-radius: var(--radius-xs);
		background: var(--muted);
		color: var(--foreground);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}
	.identity-empty {
		margin: 0;
		padding: 0.5rem;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}

	/* ── Compact mode (LeftRail 212px) ── */
	.compact .primary-bar,
	.compact .bar-controls {
		grid-template-columns: minmax(0, 1fr);
	}
	.compact .disclosure,
	.compact .my-issues-btn {
		justify-content: start;
	}
	.compact .view-options {
		justify-content: stretch;
	}
	.compact .view-options .select-field {
		grid-template-columns: minmax(0, 1fr);
		width: 100%;
	}

	@media (width >= 40rem) {
		input,
		select {
			font-size: 0.875rem;
		}
	}

	@media (width >= 48rem) {
		.filters:not(.compact) .primary-bar {
			display: flex;
			flex-wrap: wrap;
			align-items: end;
			gap: 0.625rem;
		}
		.filters:not(.compact) .search-field {
			flex: 1 1 13rem;
			max-width: 22rem;
		}
		.filters:not(.compact) .bar-controls {
			display: flex;
			flex-wrap: wrap;
			align-items: end;
			gap: 0.5rem;
		}
		.filters:not(.compact) .bar-controls .select-field {
			width: 10.5rem;
		}
		.filters:not(.compact) .disclosure,
		.filters:not(.compact) .my-issues-btn {
			width: auto;
			grid-column: auto;
		}
		.filters:not(.compact) .view-options {
			margin-inline-start: auto;
		}
		dialog.filter-dialog.is-popover .extra-fields {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		dialog.filter-dialog.is-popover .assignee-field {
			grid-column: 1 / -1;
		}
	}
</style>
