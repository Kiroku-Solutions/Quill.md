<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';
	import { getStores } from '$lib/state';
	import type { FilterState } from '$lib/state/filter.svelte';
	import { findIssueStatus } from '$lib/services/issue-view-filter';
	import { t } from '$lib/ui/strings';

	let { compact = false }: { compact?: boolean } = $props();
	const { config, templates, issues, filter, view } = getStores();
	let expanded = $state(false);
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
	const assignees = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from repository data.
		const names = new Map(config.config?.users?.map(({ id, name }) => [id, name]));
		for (const { issue } of issues.byId.values()) {
			const id = issue.fields.assignee;
			if (id && !names.has(id)) names.set(id, id);
		}
		return Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) =>
			a.name.localeCompare(b.name)
		);
	});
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
	type Chip = { key: keyof FilterState; text: string };
	const active = $derived.by(() => {
		const state = filter.filter;
		const chips: Chip[] = [];
		if (state.q)
			chips.push({
				key: 'q',
				text: t('filter.chip', { label: t('filter.searchLabel'), value: state.q })
			});
		if (state.status)
			chips.push({
				key: 'status',
				text: t('filter.chip', { label: t('filter.statusLabel'), value: nameFor(statuses, status) })
			});
		if (state.type)
			chips.push({
				key: 'type',
				text: t('filter.chip', { label: t('filter.typeLabel'), value: nameFor(types, state.type) })
			});
		if (state.assignee)
			chips.push({
				key: 'assignee',
				text: t('filter.chip', {
					label: t('filter.assigneeLabel'),
					value: nameFor(assignees, state.assignee)
				})
			});
		if (state.statusCategory && state.statusCategory !== 'all')
			chips.push({
				key: 'statusCategory',
				text: t('filter.chip', {
					label: t('filter.statusCategoryLabel'),
					value: nameFor(completion, state.statusCategory)
				})
			});
		if (state.sprintId)
			chips.push({
				key: 'sprintId',
				text: t('filter.chip', {
					label: t('filter.sprintLabel'),
					value: nameFor(sprints, state.sprintId)
				})
			});
		if (state.label)
			chips.push({
				key: 'label',
				text: t('filter.chip', { label: t('filter.labelLabel'), value: state.label })
			});
		for (const key of ['creationDate', 'updatedDate'] as const) {
			const range = state[key];
			if (range)
				chips.push({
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

	function select(key: keyof FilterState, value: string): void {
		const patch = { [key]: value || undefined };
		// Completion and exact status are alternative ways to narrow workflow state.
		if (key === 'status') filter.set({ ...patch, statusCategory: undefined });
		else if (key === 'statusCategory') filter.set({ ...patch, status: undefined });
		else filter.set(patch);
	}
	function remove(key: keyof FilterState): void {
		if (key === 'creationDate' || key === 'updatedDate') {
			const params = filter.serialize();
			const prefix = key === 'creationDate' ? 'created' : 'updated';
			params.delete(prefix + '_from');
			params.delete(prefix + '_to');
			filter.parse(params);
		} else filter.set({ [key]: undefined });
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
				{@render selector(
					'assignee',
					t('filter.assigneeLabel'),
					filter.filter.assignee ?? '',
					assignees,
					t('filter.anyone')
				)}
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
			{#each active as chip (chip.key)}
				<button
					type="button"
					class="filter-chip"
					aria-label={t('filter.remove', { name: chip.text })}
					onclick={() => remove(chip.key)}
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
	.compact .disclosure {
		justify-content: start;
	}
	@media (width >= 40rem) {
		.primary-filters {
			grid-template-columns: minmax(12rem, 24rem) minmax(8rem, 12rem) auto;
			justify-content: start;
		}
		.search-field {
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
