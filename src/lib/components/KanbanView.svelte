<script lang="ts">
	import { tick } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { findIssueStatus, matchesIssueViewFilter } from '$lib/services/issue-view-filter';
	import { getStores } from '$lib/state';
	import { IconButton } from '$lib/ui';
	import AssigneeAvatar from '$lib/ui/AssigneeAvatar.svelte';
	import { buildBasicIdMap, formatBasicIssueId, sortByBasicIssueId } from '$lib/ui/issue-id';
	import { t } from '$lib/ui/strings';
	import type { LoadedIssue } from '$lib/types';

	const { issues, filter, config, editor, mode } = getStores();
	const basicIds = $derived(buildBasicIdMap(issues.byId.values()));

	const isReadOnly = $derived(mode.isReadOnly);

	const columns = $derived(config.config?.statuses ?? []);
	const orderedIssues = $derived(sortByBasicIssueId(issues.byId.values(), basicIds));
	const rows = $derived(
		orderedIssues.filter((li) => matchesIssueViewFilter(li, filter.filter, columns))
	);
	const ownerNames = $derived(new Map(config.config?.users.map((user) => [user.id, user.name])));
	const boardId = $props.id();
	const densities = [
		{ id: 'compact', visible: 5, minWidth: '10rem' },
		{ id: 'standard', visible: 4, minWidth: '12rem' },
		{ id: 'roomy', visible: 3, minWidth: '16rem' }
	] as const;
	let densityIndex = $state(1);
	const density = $derived(densities[densityIndex]);
	let scrollRegion: HTMLDivElement | undefined = $state();
	let viewportWidth = $state(0);
	let trackWidth = $state(0);
	let scrollLeft = $state(0);
	const maxScroll = $derived(Math.max(0, trackWidth - viewportWidth));

	function pageColumns(direction: -1 | 1): void {
		scrollRegion?.scrollBy({ left: direction * viewportWidth });
	}

	async function changeDensity(direction: -1 | 1): Promise<void> {
		const region = scrollRegion;
		const progress = region
			? region.scrollLeft / Math.max(1, region.scrollWidth - region.clientWidth)
			: 0;
		densityIndex = Math.max(0, Math.min(densities.length - 1, densityIndex + direction));
		await tick();
		if (region) region.scrollLeft = progress * (region.scrollWidth - region.clientWidth);
	}

	// WAI-ARIA DnD keyboard state. When non-null, the focused card
	// is "lifted" and the next Space/Enter commits the move.
	let pickedUpId = $state<string | null>(null);
	let announcement = $state<string>('');

	// ── Native HTML5 DnD state ─────────────────────────────────────
	// Only two scalars — no arrays, no Maps, no objects to spread.
	// Updates during drag are O(1) and touch minimal reactive surface.
	let draggedId = $state<string | null>(null);
	let dropTargetId = $state<string | null>(null);

	// ── Derived data ───────────────────────────────────────────────
	const groupBy = $derived(filter.filter.groupBy ?? 'none');

	const groups = $derived.by(() => {
		if (groupBy === 'sprint') {
			const sprintIssues = orderedIssues.filter((li) => li.issue.fields.issueType === 'sprint');
			const definedGroups = sprintIssues.map((s) => ({
				id: `sprint-${s.issue.id}`,
				title: s.issue.fields.title,
				match: (issue: import('$lib/types').Issue) =>
					issue.fields.relations.some((r) => r.id === s.issue.id) ||
					s.issue.fields.relations.some((r) => r.id === issue.id)
			}));
			return [
				...definedGroups,
				{ id: 'unassigned', title: t('formFields.assigneePlaceholder'), match: () => true }
			];
		}
		if (groupBy === 'epic') {
			const epicIssues = orderedIssues.filter((li) => li.issue.fields.issueType === 'epic');
			const definedGroups = epicIssues.map((e) => ({
				id: `epic-${e.issue.id}`,
				title: e.issue.fields.title,
				match: (issue: import('$lib/types').Issue) =>
					issue.fields.relations.some((r) => r.id === e.issue.id) ||
					e.issue.fields.relations.some((r) => r.id === issue.id)
			}));
			return [
				...definedGroups,
				{ id: 'unassigned', title: t('formFields.assigneePlaceholder'), match: () => true }
			];
		}
		return [{ id: 'all', title: '', match: () => true }];
	});

	const groupedCards = $derived.by(() => {
		const result: Record<string, Record<string, LoadedIssue[]>> = {};
		for (const g of groups) {
			result[g.id] = {};
			for (const col of columns) result[g.id][col.id] = [];
		}

		for (const li of rows) {
			const group =
				groupBy !== 'none'
					? groups.find((g) => g.id !== 'unassigned' && g.match(li.issue)) ||
						groups[groups.length - 1]
					: groups[0];

			if (group) {
				const status = findIssueStatus(columns, li.issue.fields.status);
				if (status) result[group.id][status.id].push(li);
			}
		}
		return result;
	});

	// Stable Map for O(1) card lookup — only rebuilds when `rows` changes.
	const rowById = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const map = new Map<string, LoadedIssue>();
		for (const li of rows) map.set(li.issue.id, li);
		return map;
	});

	const epicsById = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const map = new Map<string, LoadedIssue>();
		for (const li of issues.byId.values()) {
			if (li.issue.fields.issueType === 'epic') {
				map.set(li.issue.id, li);
			}
		}
		return map;
	});

	function epicFor(li: LoadedIssue): string | null {
		const rel = li.issue.fields.relations.find((r) => r.type === 'parent');
		if (!rel) return null;
		const epic = epicsById.get(rel.id);
		return epic ? epic.issue.fields.title : null;
	}

	function findLoaded(id: string): LoadedIssue | undefined {
		return rowById.get(id);
	}

	function findColumnForStatus(status: string): number {
		const configured = findIssueStatus(columns, status);
		return configured ? columns.indexOf(configured) : -1;
	}

	function open(id: string): void {
		editor.open(id);
	}

	// ── Native HTML5 DnD handlers ─────────────────────────────────
	// Zero overhead during drag: only `draggedId` and
	// `dropTargetColId` (two scalars) update. No array copies, no
	// object spreads, no Map rebuilds.

	function onDragStart(e: DragEvent, li: LoadedIssue): void {
		if (isReadOnly) return;
		if (!e.dataTransfer) return;

		draggedId = li.issue.id;
		e.dataTransfer.effectAllowed = 'move';
		e.dataTransfer.setData('text/plain', String(li.issue.id));
	}

	function onDragOver(e: DragEvent, groupId: string, colId: string): void {
		if (isReadOnly) return;
		if (draggedId === null) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		const target = `${groupId}:${colId}`;
		if (dropTargetId !== target) {
			dropTargetId = target;
		}
	}

	function onDragLeave(e: DragEvent, groupId: string, colId: string): void {
		// Only clear if we're leaving the column itself, not a child.
		const related = e.relatedTarget as Node | null;
		const currentTarget = e.currentTarget as HTMLElement;
		if (related && currentTarget.contains(related)) return;
		if (dropTargetId === `${groupId}:${colId}`) {
			dropTargetId = null;
		}
	}

	function onDrop(e: DragEvent, colId: string): void {
		e.preventDefault();
		dropTargetId = null;

		if (draggedId === null) {
			return;
		}

		const movedId = draggedId;
		draggedId = null;

		checkDoDAndSave(movedId, colId);
	}

	function onDragEnd(): void {
		draggedId = null;
		dropTargetId = null;
	}

	let dodModalOpen = $state(false);
	let dodPendingIssueId = $state<string | null>(null);
	let dodPendingColId = $state<string | null>(null);
	let dodPendingFocus: 'card' | 'select' | null = null;
	let dodDialog: HTMLDialogElement | undefined = $state();
	let dodChecks = $state<boolean[]>([]);

	const dodList = $derived(config.config?.definition_of_done ?? []);
	const dodAllChecked = $derived(dodChecks.length > 0 && dodChecks.every((c) => c));

	function checkDoDAndSave(
		id: string,
		newStatus: string,
		restoreFocus: 'card' | 'select' | null = null
	): void {
		if (
			isReadOnly ||
			findIssueStatus(columns, findLoaded(id)?.issue.fields.status ?? '')?.id === newStatus
		)
			return;
		const statusObj = columns.find((c) => c.id === newStatus);
		if (statusObj && statusObj.category === 'done' && dodList.length > 0) {
			dodPendingIssueId = id;
			dodPendingColId = newStatus;
			dodPendingFocus = restoreFocus;
			dodChecks = dodList.map(() => false);
			dodModalOpen = true;
			void tick().then(() => dodDialog?.showModal());
			return;
		}
		storesUpdateAndSave(id, newStatus);
		if (restoreFocus === 'select') focusCard(id, 'select');
	}

	function confirmDoD(): void {
		if (dodPendingIssueId !== null && dodPendingColId !== null) {
			storesUpdateAndSave(dodPendingIssueId, dodPendingColId);
		}
		cancelDoD();
	}

	function cancelDoD(): void {
		const id = dodPendingIssueId;
		const control = dodPendingFocus;
		dodDialog?.close();
		dodModalOpen = false;
		dodPendingIssueId = null;
		dodPendingColId = null;
		dodPendingFocus = null;
		if (id && control) focusCard(id, control);
	}

	function storesUpdateAndSave(id: string, newStatus: string): void {
		const li = findLoaded(id);
		if (!li || isReadOnly) return;
		const oldStatus = li.issue.fields.status;
		if (oldStatus === newStatus) return;
		issues.update(id, { fields: { status: newStatus } });

		issues.save(id).catch((err) => {
			console.error('Save failed during DND:', err);
			issues.update(id, { fields: { status: oldStatus } });
		});
	}

	function focusCard(id: string, control: 'card' | 'select' = 'card'): void {
		void tick().then(() => {
			const attr = control === 'select' ? 'data-move-card-id' : 'data-card-id';
			const el = document.querySelector<HTMLElement>(`[${attr}="${CSS.escape(id)}"]`);
			(el ?? document.querySelector<HTMLElement>('[data-testid="kanban-view"]'))?.focus();
		});
	}

	/**
	 * WAI-ARIA DnD pickup handshake. The keyboard reorder verb is
	 * always available in Remote Edit Mode (FR-5) — Kanban drags land
	 * as commits on the edit branch via the same path as the editor
	 * Save button. `announce` runs so the screen-reader user always
	 * hears feedback. Returns `true` if the event was consumed by the
	 * DnD pattern (caller should NOT also handle it as a plain
	 * keyboard action).
	 */
	function handlePickupToggle(li: LoadedIssue): boolean {
		const id = li.issue.id;
		const displayId = formatBasicIssueId(id, basicIds);
		if (pickedUpId === null) {
			pickedUpId = id;
			announcement = t('kanban.pickedUp', { id: displayId });
			return true;
		}
		if (pickedUpId === id) {
			// Drop in place — no status change, just clear the pickup.
			pickedUpId = null;
			announcement = t('kanban.dropped', {
				id: displayId,
				col: findIssueStatus(columns, li.issue.fields.status)?.name ?? li.issue.fields.status
			});
			return true;
		}
		// Pick up a different card; replace the lifted one.
		pickedUpId = id;
		announcement = t('kanban.pickedUp', { id: displayId });
		return true;
	}

	function onCardKeydown(e: KeyboardEvent, li: LoadedIssue): void {
		const colIdx = findColumnForStatus(li.issue.fields.status);
		if (colIdx < 0) return;

		let targetGroup = groups[0];
		if (groupBy !== 'none') {
			targetGroup =
				groups.find((g) => g.id !== 'unassigned' && g.match(li.issue)) || groups[groups.length - 1];
		}
		if (!targetGroup) return;

		const colCards = groupedCards[targetGroup.id]?.[columns[colIdx].id] ?? [];
		const withinIdx = colCards.findIndex((c) => c.issue.id === li.issue.id);

		// Escape cancels an active pickup. Outside of pickup mode
		// the key is unused so it falls through (the document
		// defaults handle blur etc.).
		if (e.key === 'Escape' && pickedUpId !== null) {
			e.preventDefault();
			e.stopPropagation();
			announcement = t('kanban.cancelled', { id: formatBasicIssueId(li.issue.id, basicIds) });
			pickedUpId = null;
			focusCard(li.issue.id);
			return;
		}

		// F2 / `o` is the explicit "activate" verb that opens the
		// editor. This is the standard WAI-ARIA replacement for
		// the "Enter opens" shortcut that previously collided
		// with the DnD pickup pattern.
		if (e.key === 'F2' || (e.key === 'o' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
			e.preventDefault();
			e.stopPropagation();
			pickedUpId = null;
			open(li.issue.id);
			return;
		}

		let targetColIdx = colIdx;
		let targetWithin = -1;

		switch (e.key) {
			case 'ArrowLeft':
				if (!isReadOnly) targetColIdx = Math.max(0, colIdx - 1);
				break;
			case 'ArrowRight':
				if (!isReadOnly) targetColIdx = Math.min(columns.length - 1, colIdx + 1);
				break;
			case 'ArrowUp':
				targetWithin = Math.max(0, withinIdx - 1);
				break;
			case 'ArrowDown':
				targetWithin = withinIdx + 1;
				break;
			case 'Enter':
			case ' ':
				if (isReadOnly) return;
				// Space / Enter on a focused card is now the DnD
				// pickup / drop verb (Step 8, NFR-4 WAI-ARIA
				// parity). The arrow-only path remains the primary
				// "fast move" interaction (ERS NFR-4 explicit
				// requirement).
				e.preventDefault();
				e.stopPropagation();
				handlePickupToggle(li);
				return;
			default:
				return;
		}
		e.preventDefault();
		const targetCol = columns[targetColIdx];
		if (!targetCol) return;
		const bucket = groupedCards[targetGroup.id]?.[targetCol.id] ?? [];
		const targetCard =
			targetWithin >= 0 ? (bucket[targetWithin] ?? bucket[bucket.length - 1]) : bucket[0];

		const lifted = pickedUpId === li.issue.id;

		if (targetColIdx !== colIdx) {
			// Cross-column move: update the focused card's status.
			// In Local Mode this is a synchronous `LocalFsAdapter.write`;
			// in Remote Mode the call enqueues against the commit
			// queue and the debounce coalesces multiple drags.
			checkDoDAndSave(li.issue.id, targetCol.id, 'card');
			if (dodModalOpen) {
				pickedUpId = null;
				return;
			}
			if (lifted) {
				// Implicit drop: the arrow key finishes the lift.
				announcement = t('kanban.dropped', {
					id: formatBasicIssueId(li.issue.id, basicIds),
					col: targetCol.name
				});
				pickedUpId = null;
			}
		}
		// Refocus a real card after the move so the next keystroke
		// has a target.
		if (targetCard) {
			focusCard(targetCard.issue.id);
		} else {
			focusCard(li.issue.id);
		}
	}
</script>

<!--
	Live region for pickup / drop / cancel announcements. Visually
	hidden (`sr-only`) but announced by screen readers via the
	`aria-live="polite"` channel. Mounted unconditionally so the
	first pickup fires the announcement immediately.
-->
<div class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="kanban-live">
	{announcement}
</div>

<div
	class="board"
	data-testid="kanban-view"
	role="region"
	tabindex="-1"
	aria-label={t('leftrail.view.kanban')}
>
	{#if columns.length > 0}
		<div class="board-controls">
			<div class="control-group" role="group" aria-label={t('kanban.columnNavigation')}>
				<IconButton
					label={t('kanban.previousColumns')}
					aria-controls={boardId}
					title={t('kanban.previousColumns')}
					disabled={scrollLeft <= 1}
					onclick={() => pageColumns(-1)}
				>
					<ChevronLeft class="size-4" aria-hidden="true" />
				</IconButton>
				<span>{t('kanban.columnCount', { n: columns.length })}</span>
				<IconButton
					label={t('kanban.nextColumns')}
					aria-controls={boardId}
					title={t('kanban.nextColumns')}
					disabled={scrollLeft >= maxScroll - 1}
					onclick={() => pageColumns(1)}
				>
					<ChevronRight class="size-4" aria-hidden="true" />
				</IconButton>
			</div>
			<div class="control-group" role="group" aria-label={t('kanban.density')}>
				<IconButton
					label={t('common.decreaseZoom')}
					aria-controls={boardId}
					title={t('common.decreaseZoom')}
					disabled={densityIndex === 0}
					onclick={() => changeDensity(-1)}
				>
					<Minus class="size-4" aria-hidden="true" />
				</IconButton>
				<span aria-live="polite">{t(`kanban.densityOptions.${density.id}`)}</span>
				<IconButton
					label={t('common.increaseZoom')}
					aria-controls={boardId}
					title={t('common.increaseZoom')}
					disabled={densityIndex === densities.length - 1}
					onclick={() => changeDensity(1)}
				>
					<Plus class="size-4" aria-hidden="true" />
				</IconButton>
			</div>
		</div>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the board.) -->
		<div
			id={boardId}
			role="region"
			aria-label={t('kanban.columnNavigation')}
			tabindex={maxScroll > 1 ? 0 : undefined}
			class="board-scroll"
			bind:this={scrollRegion}
			bind:clientWidth={viewportWidth}
			onscroll={(event) => (scrollLeft = event.currentTarget.scrollLeft)}
		>
			<div
				class="board-track"
				bind:offsetWidth={trackWidth}
				style:--lane-count={columns.length}
				style:--lane-min={density.minWidth}
				style:--columns-per-screen={density.visible}
			>
				{#each groups as group (group.id)}
					{#if groupBy === 'none' || groupBy === undefined}
						<div class="lanes">
							{@render columnSet(group)}
						</div>
					{:else}
						<details
							class="group/sprint overflow-hidden rounded-xl border border-border bg-surface"
							open
						>
							<summary
								class="hover:bg-surface-dark focus-visible:bg-surface-dark flex cursor-pointer list-none items-center gap-2 border-b border-border px-6 py-4 font-bold text-foreground transition-colors outline-none select-none [&::-webkit-details-marker]:hidden"
							>
								<svg
									class="h-5 w-5 text-muted-foreground transition-transform group-open/sprint:rotate-90"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
									><path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M9 5l7 7-7 7"
									></path></svg
								>
								{group.title}
							</summary>
							<div class="lanes grouped">
								{@render columnSet(group)}
							</div>
						</details>
					{/if}
				{/each}
			</div>
		</div>
	{/if}
</div>

{#snippet columnSet(group: { id: string; title: string })}
	{#each columns as col (col.id)}
		{@const colCards = groupedCards[group.id]?.[col.id] ?? []}
		{@const isDropTarget = dropTargetId === `${group.id}:${col.id}` && draggedId !== null}
		<section
			role="group"
			aria-label={col.name}
			class="lane"
			class:target={isDropTarget}
			style:--accent={col.color}
			data-testid="kanban-column"
			data-column-id={col.id}
			ondragover={(e) => onDragOver(e, group.id, col.id)}
			ondragleave={(e) => onDragLeave(e, group.id, col.id)}
			ondrop={(e) => onDrop(e, col.id)}
		>
			<header class="lane-head">
				<h3 title={col.name} data-testid="kanban-column-header">{col.name}</h3>
				<span>{colCards.length}</span>
			</header>
			<ul class="cards">
				{#each colCards as li (li.issue.id)}
					{@const isLifted = pickedUpId === li.issue.id}
					{@const assignee = li.issue.fields.assignee?.trim() ?? ''}
					{@const owner = ownerNames.get(assignee)?.trim() || assignee}
					{@const displayId = formatBasicIssueId(li.issue.id, basicIds)}
					<li class="card" class:lifted={isLifted} class:dragging={draggedId === li.issue.id}>
						<button
							type="button"
							class="card-open"
							draggable={!isReadOnly}
							data-testid="kanban-card"
							data-card-id={li.issue.id}
							data-lifted={isLifted ? 'true' : 'false'}
							aria-pressed={isLifted}
							aria-describedby={isLifted ? 'kanban-activate-hint' : undefined}
							aria-label={t('kanban.cardAria', {
								id: displayId,
								title: li.issue.fields.title,
								col: col.name,
								owner: owner || t('formFields.assigneePlaceholder')
							})}
							title={[li.issue.fields.title, epicFor(li), li.issue.fields.issueType, owner]
								.filter(Boolean)
								.join(' · ')}
							onclick={() => open(li.issue.id)}
							onkeydown={(e) => onCardKeydown(e, li)}
							ondragstart={(e) => onDragStart(e, li)}
							ondragend={onDragEnd}
						>
							<span class="card-meta">
								<span class="identifier">#{displayId}</span>
								<AssigneeAvatar name={owner} identity={assignee} />
							</span>
							<span class="card-title">{li.issue.fields.title}</span>
						</button>
						{#if !isReadOnly}
							<label class="move">
								<svg
									class="h-4 w-4"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M3 8h18l-4-4m4 12H3l4 4" />
								</svg>
								<select
									data-move-card-id={li.issue.id}
									aria-label={t('filter.statusLabel') + ' · #' + displayId}
									value={col.id}
									onchange={(e) => {
										const next = e.currentTarget.value;
										e.currentTarget.value = col.id;
										checkDoDAndSave(
											li.issue.id,
											next,
											document.activeElement === e.currentTarget ? 'select' : null
										);
									}}
								>
									{#each columns as choice (choice.id)}<option value={choice.id}
											>{choice.name}</option
										>{/each}
								</select>
							</label>
						{/if}
					</li>
				{/each}
			</ul>
			{#if colCards.length === 0}<p class="empty">{t('formFields.noIssues')}</p>{/if}
		</section>
	{/each}
{/snippet}
<span id="kanban-activate-hint" class="sr-only">{t('kanban.activateHint')}</span>

{#if dodModalOpen}
	<dialog
		bind:this={dodDialog}
		class="fixed inset-0 m-auto max-w-[calc(100%-2rem)] rounded-xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-background/80"
		oncancel={(event) => {
			event.preventDefault();
			cancelDoD();
		}}
		aria-modal="true"
		aria-labelledby="dod-title"
	>
		<div class="flex w-[400px] max-w-full flex-col overflow-hidden">
			<div class="border-b border-border px-6 py-4">
				<h3 id="dod-title" class="text-lg font-bold text-foreground">
					{t('kanban.dodTitle', { default: 'Definition of Done' })}
				</h3>
				<p class="mt-1 text-xs text-muted-foreground">
					{t('kanban.dodSubtitle', {
						default: 'Please verify the following requirements before completing this task:'
					})}
				</p>
			</div>
			<div class="max-h-[60vh] space-y-2 overflow-y-auto p-6 sm:space-y-4">
				{#each dodList as dodItem, i (i)}
					<label
						class="group flex min-h-11 cursor-pointer items-center gap-3 sm:min-h-0 sm:items-start"
					>
						<div class="relative flex h-5 w-5 shrink-0 items-center justify-center sm:mt-0.5">
							<input
								type="checkbox"
								bind:checked={dodChecks[i]}
								class="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-muted-foreground bg-background transition-colors checked:border-primary checked:bg-primary"
							/>
							<svg
								class="pointer-events-none absolute h-3.5 w-3.5 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="3"
								aria-hidden="true"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
							</svg>
						</div>
						<span
							class="text-sm leading-snug text-foreground/90 transition-colors group-hover:text-foreground"
							>{dodItem}</span
						>
					</label>
				{/each}
			</div>
			<div class="flex justify-end gap-3 border-t border-border bg-muted/20 px-6 py-4">
				<button
					type="button"
					class="min-h-11 rounded bg-transparent px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-foreground/5 sm:min-h-0"
					onclick={cancelDoD}
				>
					{t('common.cancel', { default: 'Cancel' })}
				</button>
				<button
					type="button"
					class="min-h-11 rounded px-4 py-2 text-sm font-bold transition-colors sm:min-h-0 {dodAllChecked
						? 'bg-primary text-primary-foreground hover:bg-primary/90'
						: 'cursor-not-allowed bg-muted text-muted-foreground'}"
					disabled={!dodAllChecked}
					onclick={confirmDoD}
				>
					{t('common.confirm', { default: 'Confirm' })}
				</button>
			</div>
		</div>
	</dialog>
{/if}

<style>
	.board {
		height: 100%;
		min-width: 0;
		max-width: 100%;
		overflow: auto;
		padding: 0.75rem 1rem 1.5rem;
	}
	@media (width >= 40rem) {
		.board {
			padding-inline: 1.5rem;
		}
	}
	@media (width >= 64rem) {
		.board {
			padding-inline: 2.5rem;
		}
	}
	.board-controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding-block-end: 0.5rem;
	}
	.control-group {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--muted-foreground);
		font-size: 0.8125rem;
	}
	.control-group > span {
		padding-inline: 0.25rem;
	}
	@media (pointer: coarse), (width < 40rem) {
		.control-group :global(button) {
			min-height: 2.75rem;
			min-width: 2.75rem;
		}
	}
	.board-scroll {
		overflow-x: auto;
		overscroll-behavior-x: contain;
	}
	.board-scroll:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}
	.board-track {
		--lane-gap: 0.75rem;
		display: grid;
		gap: 0.75rem;
		width: max(
			100%,
			calc(
				(100% + var(--lane-gap)) * var(--lane-count) / var(--columns-per-screen) - var(--lane-gap)
			)
		);
		min-width: calc((var(--lane-min) + var(--lane-gap)) * var(--lane-count) - var(--lane-gap));
	}
	.lanes {
		display: grid;
		grid-template-columns: repeat(var(--lane-count), minmax(0, 1fr));
		gap: var(--lane-gap);
		padding: 3px 2px 0.75rem;
	}
	.grouped {
		padding: 0.75rem;
	}
	.lane {
		min-width: 0;
		border-radius: 0.45rem;
	}
	.target {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
		background: var(--color-muted);
	}
	.lane-head,
	.card-meta {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.lane-head {
		margin: 0 0 0.55rem;
		padding: 0.3rem 0.2rem;
		font-size: 0.94rem;
	}
	.lane-head h3 {
		min-width: 0;
		overflow: hidden;
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.lane-head > span {
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.cards {
		list-style: none;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;
	}
	.card {
		position: relative;
		min-width: 0;
		border: 1px solid var(--color-border);
		border-radius: 0.45rem;
		background: var(--color-surface);
	}
	.card:hover,
	.card:focus-within,
	.lifted {
		border-color: var(--color-muted-foreground);
	}
	.dragging {
		opacity: 0.55;
	}
	.card-open {
		display: block;
		width: 100%;
		text-align: left;
		padding: 0.5rem 0.75rem 0.625rem;
		color: var(--color-foreground);
		border-radius: inherit;
	}
	.card-open[draggable='true'] {
		cursor: grab;
	}
	.card-open:focus-visible,
	.move:focus-within {
		outline: 2px solid var(--color-primary);
		outline-offset: 1px;
	}
	.card-meta {
		justify-content: space-between;
		min-height: 1.45rem;
	}
	.identifier {
		min-width: 0;
		font-family: var(--font-mono);
		font-size: 0.78rem;
		color: var(--color-muted-foreground);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.card-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		font-size: 1rem;
		line-height: 1.3;
		font-weight: 600;
	}
	.move {
		position: absolute;
		top: 0.12rem;
		right: 2.3rem;
		display: grid;
		place-items: center;
		min-width: 1.65rem;
		height: 1.65rem;
		border-radius: 0.3rem;
		background: var(--color-surface);
		color: var(--color-muted-foreground);
		opacity: 0;
	}
	.card:hover .move,
	.card:focus-within .move {
		opacity: 1;
	}
	.move select {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		cursor: pointer;
	}
	.empty {
		font-size: 0.8rem;
		color: var(--color-muted-foreground);
		border: 1px dashed var(--color-border);
		border-radius: 0.45rem;
		padding: 0.5rem 0.65rem;
	}
	dialog:modal {
		overscroll-behavior: contain;
	}
	dialog::backdrop {
		overflow: hidden;
		overscroll-behavior: contain;
	}
	@media (hover: none), (max-width: 640px) {
		.move {
			opacity: 1;
			min-width: 44px;
			height: 44px;
			right: 0;
			top: 0;
		}
		.card:has(.move) .card-meta {
			margin-right: 2.75rem;
		}
		.card:has(.move) .card-title {
			padding-right: 2.75rem;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.board *,
		.board *::before {
			transition: none !important;
			animation: none !important;
		}
	}
</style>
