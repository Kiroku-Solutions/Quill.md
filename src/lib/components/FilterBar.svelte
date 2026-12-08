<script lang="ts">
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

	let { compact = false }: { compact?: boolean } = $props();
	const { config, templates, issues, filter, view } = getStores();
	let expanded = $state(false);
	let assigneePopoverOpen = $state(false);
	let pendingMyIssuesPick = $state(false);
	let savedUserId = $state<string | null>(readStorage(CURRENT_USER_STORAGE_KEY));
	const panelId = $props.id();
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
	const assigneeSelectOptions = $derived([
		...assignees,
		{ id: UNASSIGNED_ASSIGNEE, name: t('filter.unassigned') }
	]);
	const selectedAssignees = $derived(getSelectedAssignees(filter.filter));
	const singleSelectAssigneeValue = $derived(
		selectedAssignees.length === 1 ? selectedAssignees[0] : ''
	);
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

	$effect(() => {
		if (!assigneePopoverOpen) {
			pendingMyIssuesPick = false;
		}
	});

	function select(key: keyof FilterState, value: string): void {
		if (key === 'assignee') {
			filter.set({ assignees: value ? [value] : [] });
			return;
		}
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
		if (pendingMyIssuesPick) {
			pendingMyIssuesPick = false;
			filter.set({ assignees: [userId] });
			assigneePopoverOpen = false;
		}
	}
	function toggleMyIssues(): void {
		if (currentUserId) {
			pendingMyIssuesPick = false;
			filter.set({ assignees: isMyIssuesActive ? [] : [currentUserId] });
			return;
		}
		expanded = true;
		assigneePopoverOpen = true;
		pendingMyIssuesPick = true;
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
</script>

<div class="filters" class:compact data-testid="workspace-filters">
	<div class="primary-filters">
		<label class="search-field">
			<span>{t('filter.searchLabel')}</span>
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
		{@render selector('status', t('filter.statusLabel'), status, statuses, t('filter.allStatuses'))}
		<button
			type="button"
			class="control disclosure"
			aria-expanded={expanded}
			aria-controls={panelId}
			onclick={() => (expanded = !expanded)}
		>
			<SlidersHorizontal size={16} aria-hidden="true" />
			{t('filter.moreFilters')}
			{#if extraCount}<span class="filter-count">{extraCount}</span>{/if}
			<ChevronDown size={16} aria-hidden="true" />
		</button>
		{#if !isGraph && assignees.length > 0}
			<button
				type="button"
				class="control my-issues-btn"
				class:active={isMyIssuesActive}
				aria-pressed={isMyIssuesActive}
				data-testid="filter-my-issues"
				onclick={toggleMyIssues}
			>
				<UserCheck size={16} aria-hidden="true" />
				<span>{t('filter.myIssues')}</span>
			</button>
		{/if}
	</div>
	<div id={panelId} hidden={!expanded} class="filter-panel">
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
				<div class="assignee-filter-group">
					{@render selector(
						'assignee',
						t('filter.assigneeLabel'),
						singleSelectAssigneeValue,
						assigneeSelectOptions,
						t('filter.anyone')
					)}
					<AssigneeFilterPopover
						{assignees}
						{unassignedCount}
						selected={selectedAssignees}
						{currentUserId}
						bind:open={assigneePopoverOpen}
						onChange={handleAssigneesChange}
						onSetCurrentUser={handleSetCurrentUser}
					/>
				</div>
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
		</div>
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
	{#if canGroup}
		<div class="view-options">
			{@render selector('groupBy', t('filter.viewLevel'), filter.filter.groupBy ?? 'none', groups)}
		</div>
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
		<span>{label}</span>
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
		gap: 0.75rem;
	}
	.primary-filters {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 0.75rem;
	}
	label {
		display: grid;
		min-width: 0;
		gap: 0.375rem;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--muted-foreground);
	}
	.search-field {
		grid-column: 1 / -1;
	}
	.search-input {
		position: relative;
		display: flex;
		align-items: center;
	}
	.search-input :global(svg) {
		position: absolute;
		left: 0.75rem;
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
	button:hover {
		background: var(--muted);
	}
	button:focus-visible,
	input:focus-visible,
	select:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}
	.disclosure {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		list-style: none;
	}
	.my-issues-btn {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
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
		font-variant-numeric: tabular-nums;
	}
	.filter-panel {
		min-width: 0;
		padding-block: 0.75rem;
		border-block: 1px solid var(--border);
	}
	.filter-help {
		margin-bottom: 0.75rem;
		font-size: 0.8125rem;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
	.extra-fields {
		display: grid;
		gap: 0.75rem;
	}
	.assignee-filter-group {
		display: grid;
		gap: 0.375rem;
		min-width: 0;
		align-content: start;
	}
	.active-filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.filter-chip {
		display: flex;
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
		font-size: 0.8125rem;
		font-weight: 500;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.view-options {
		display: flex;
		justify-content: end;
	}
	.view-options .select-field {
		grid-template-columns: auto minmax(0, 10rem);
		align-items: center;
		gap: 0.5rem;
	}
	.compact .primary-filters,
	.compact .extra-fields {
		grid-template-columns: minmax(0, 1fr);
	}
	.compact .disclosure,
	.compact .my-issues-btn {
		justify-content: start;
	}
	@media (width >= 40rem) {
		.primary-filters {
			grid-template-columns: minmax(10rem, 20rem) minmax(8rem, 12rem) auto auto;
			justify-content: start;
		}
		.search-field,
		.my-issues-btn {
			grid-column: auto;
		}
		.extra-fields {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (width >= 64rem) {
		.extra-fields {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
</style>
