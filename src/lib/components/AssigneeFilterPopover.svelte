<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Search from '@lucide/svelte/icons/search';
	import Star from '@lucide/svelte/icons/star';
	import Users from '@lucide/svelte/icons/users';
	import { UNASSIGNED_ASSIGNEE } from '$lib/state/filter.svelte';
	import { t } from '$lib/ui/strings';

	export interface AssigneeOption {
		readonly id: string;
		readonly name: string;
		readonly count: number;
	}

	let {
		assignees,
		unassignedCount,
		selected,
		currentUserId,
		onChange,
		onSetCurrentUser,
		open = $bindable(false)
	}: {
		assignees: readonly AssigneeOption[];
		unassignedCount: number;
		selected: readonly string[];
		currentUserId: string | null;
		onChange: (next: string[]) => void;
		onSetCurrentUser: (userId: string) => void;
		open?: boolean;
	} = $props();

	const popoverId = $props.id();
	let search = $state('');
	let rootEl = $state<HTMLDivElement | null>(null);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let searchInputEl = $state<HTMLInputElement | null>(null);

	const trimmedSearch = $derived(search.trim().toLowerCase());
	const filteredAssignees = $derived(
		trimmedSearch
			? assignees.filter(
					(user) =>
						user.name.toLowerCase().includes(trimmedSearch) ||
						user.id.toLowerCase().includes(trimmedSearch)
				)
			: assignees
	);
	const showUnassigned = $derived(
		!trimmedSearch || t('filter.unassigned').toLowerCase().includes(trimmedSearch)
	);
	const triggerSummary = $derived.by(() => {
		if (selected.length === 0) return t('filter.selectAssignees');
		if (selected.length === 1) {
			const only = selected[0];
			if (only === UNASSIGNED_ASSIGNEE) return t('filter.unassigned');
			return assignees.find((entry) => entry.id === only)?.name ?? only;
		}
		return t('filter.assigneesSelected', { n: selected.length });
	});

	function close(restoreFocus = false): void {
		open = false;
		search = '';
		if (restoreFocus) triggerEl?.focus();
	}

	function toggleOpen(): void {
		if (open) close(false);
		else open = true;
	}

	function toggleAssignee(id: string): void {
		if (selected.includes(id)) {
			onChange(selected.filter((entry) => entry !== id));
		} else {
			onChange([...selected, id]);
		}
	}

	function clearSelection(): void {
		onChange([]);
	}

	$effect(() => {
		if (!open) return;

		queueMicrotask(() => {
			searchInputEl?.focus();
		});

		function handlePointerDown(event: PointerEvent): void {
			if (!rootEl) return;
			const target = event.target;
			if (target instanceof Node && !rootEl.contains(target)) {
				close(false);
			}
		}

		function handleKeyDown(event: KeyboardEvent): void {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				close(true);
			}
		}

		document.addEventListener('pointerdown', handlePointerDown);
		document.addEventListener('keydown', handleKeyDown);
		return () => {
			document.removeEventListener('pointerdown', handlePointerDown);
			document.removeEventListener('keydown', handleKeyDown);
		};
	});

	const popoverHasPopup = 'dialog' as const;
</script>

<div class="assignee-popover" bind:this={rootEl}>
	<button
		type="button"
		class="popover-trigger"
		class:has-selection={selected.length > 0}
		bind:this={triggerEl}
		aria-expanded={open}
		aria-controls={popoverId}
		aria-haspopup={popoverHasPopup}
		data-testid="assignee-filter-trigger"
		onclick={toggleOpen}
	>
		<Users size={15} aria-hidden="true" />
		<span class="trigger-text">{triggerSummary}</span>
		{#if selected.length > 0}
			<span class="trigger-badge">{selected.length}</span>
		{/if}
		<ChevronDown size={15} aria-hidden="true" />
	</button>

	{#if open}
		<div
			id={popoverId}
			class="popover-panel"
			role="dialog"
			aria-label={t('filter.assigneePopoverLabel')}
			data-testid="assignee-filter-popover"
		>
			<div class="popover-search">
				<Search size={14} aria-hidden="true" />
				<input
					type="search"
					bind:this={searchInputEl}
					bind:value={search}
					aria-label={t('filter.assigneeSearchLabel')}
					placeholder={t('filter.assigneeSearchPlaceholder')}
					data-testid="assignee-search-input"
				/>
			</div>

			{#if showUnassigned}
				<div class="popover-section">
					<label class="option-row" data-testid="assignee-option-unassigned">
						<input
							type="checkbox"
							checked={selected.includes(UNASSIGNED_ASSIGNEE)}
							onchange={() => toggleAssignee(UNASSIGNED_ASSIGNEE)}
						/>
						<span class="option-name">{t('filter.unassigned')}</span>
						<span class="option-count">{unassignedCount}</span>
					</label>
				</div>
			{/if}

			<div class="popover-list" role="group" aria-label={t('filter.assigneeLabel')}>
				{#each filteredAssignees as user (user.id)}
					<div class="member-row" data-testid={`assignee-row-${user.id}`}>
						<label class="option-row">
							<input
								type="checkbox"
								checked={selected.includes(user.id)}
								onchange={() => toggleAssignee(user.id)}
							/>
							<span class="option-name">{user.name}</span>
							<span class="option-count">{user.count}</span>
						</label>
						<button
							type="button"
							class="me-button"
							class:is-me={currentUserId === user.id}
							aria-pressed={currentUserId === user.id}
							aria-label={t('filter.setAsMeAria', { name: user.name })}
							title={t('filter.setAsMeAria', { name: user.name })}
							data-testid={`assignee-set-me-${user.id}`}
							onclick={() => onSetCurrentUser(user.id)}
						>
							<Star size={13} aria-hidden="true" />
							<span>{t('filter.meBadge')}</span>
						</button>
					</div>
				{:else}
					{#if !showUnassigned}
						<p class="empty-message">{t('filter.noMatchingAssignees')}</p>
					{/if}
				{/each}
			</div>

			{#if selected.length > 0}
				<div class="popover-footer">
					<button
						type="button"
						class="clear-button"
						data-testid="assignee-filter-clear"
						onclick={clearSelection}
					>
						{t('filter.clearAssignees')}
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.assignee-popover {
		position: relative;
		min-width: 0;
	}
	.popover-trigger {
		display: flex;
		align-items: center;
		gap: 0.4375rem;
		width: 100%;
		min-width: 0;
		min-height: 2.25rem;
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--foreground);
		font-size: 0.8125rem;
		font-weight: 500;
		text-align: start;
		cursor: pointer;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out);
	}
	.popover-trigger:hover {
		background: var(--muted);
	}
	.popover-trigger.has-selection {
		border-color: var(--primary);
	}
	.popover-trigger:focus-visible,
	.popover-search input:focus-visible,
	.me-button:focus-visible,
	.clear-button:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}
	.popover-trigger :global(svg) {
		flex-shrink: 0;
	}
	.trigger-text {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.trigger-badge {
		flex-shrink: 0;
		padding: 0.0625rem 0.375rem;
		border-radius: var(--radius-sm);
		background: var(--muted);
		color: var(--foreground);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}
	.popover-panel {
		position: absolute;
		z-index: 30;
		top: calc(100% + 0.375rem);
		left: 0;
		width: max(100%, 16rem);
		max-width: min(21rem, calc(100vw - 1.5rem));
		display: grid;
		gap: 0.5rem;
		padding: 0.625rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--foreground);
		box-shadow: var(--shadow-soft);
	}
	.popover-search {
		position: relative;
		display: flex;
		align-items: center;
	}
	.popover-search :global(svg) {
		position: absolute;
		left: 0.625rem;
		color: var(--muted-foreground);
		pointer-events: none;
	}
	.popover-search input {
		width: 100%;
		min-width: 0;
		min-height: 2.25rem;
		padding: 0.375rem 0.625rem 0.375rem 2rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--background);
		color: var(--foreground);
		font-size: 0.8125rem;
	}
	.popover-search input::placeholder {
		color: var(--muted-foreground);
	}
	.popover-section {
		padding-bottom: 0.375rem;
		border-bottom: 1px solid var(--border);
	}
	.popover-list {
		display: grid;
		gap: 0.125rem;
		max-height: 14rem;
		overflow-y: auto;
	}
	.member-row {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-width: 0;
	}
	.option-row {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.125rem;
		padding: 0.25rem 0.375rem;
		border-radius: var(--radius-xs);
		color: var(--foreground);
		font-size: 0.8125rem;
		font-weight: 500;
		cursor: pointer;
	}
	.option-row:hover {
		background: var(--muted);
	}
	.option-row input[type='checkbox'] {
		flex-shrink: 0;
		width: 1rem;
		height: 1rem;
		accent-color: var(--primary);
		cursor: pointer;
	}
	.option-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.option-count {
		flex-shrink: 0;
		padding: 0.0625rem 0.375rem;
		border-radius: var(--radius-xs);
		background: var(--muted);
		color: var(--foreground);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}
	.me-button {
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-height: 1.875rem;
		padding: 0.1875rem 0.4375rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-xs);
		background: var(--surface);
		color: var(--muted-foreground);
		font-size: 0.75rem;
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color var(--motion-fast) var(--ease-out),
			border-color var(--motion-fast) var(--ease-out),
			color var(--motion-fast) var(--ease-out);
	}
	.me-button:hover {
		background: var(--muted);
		color: var(--foreground);
	}
	.me-button.is-me {
		border-color: var(--primary);
		background: var(--primary);
		color: var(--primary-foreground);
	}
	.empty-message {
		margin: 0;
		padding: 0.5rem 0.375rem;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}
	.popover-footer {
		display: flex;
		justify-content: end;
		padding-top: 0.375rem;
		border-top: 1px solid var(--border);
	}
	.clear-button {
		min-height: 2rem;
		padding: 0.25rem 0.5rem;
		border: none;
		border-radius: var(--radius-xs);
		background: transparent;
		color: var(--foreground);
		font-size: 0.8125rem;
		font-weight: 500;
		text-decoration: underline;
		text-underline-offset: 0.2em;
		cursor: pointer;
	}
	.clear-button:hover {
		background: var(--muted);
	}
</style>
