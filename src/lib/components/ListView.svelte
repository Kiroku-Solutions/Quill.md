<!--
	ListView.svelte — sortable table of issues (sub-phase 6E polish).

	Behaviours inherited from 6C:
	  - Inline filter logic (search / status / type) is unchanged; the
	    6C tests cover it. The `rows` derived array is the source of
	    truth for the table body.

	Behaviours added in 6E:
	  - Sort indicator chevron (▲/▼) next to the active sort column.
	    The chevron is `aria-hidden="true"`; the active sort direction
	    is communicated via `aria-sort` on the `<th>`.
	  - "X of Y issues" header above the table — X is the filtered
	    count, Y is the total.
	  - Full keyboard nav: ↓ / ↑ move the focused row, Enter / Space
	    open the editor. Each row is `tabindex="0"` with `role="button"`
	    and an `aria-label` like "Open issue N: <title>". The first
	    row is auto-focused on mount.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { getStores } from '$lib/state';
	import { t } from '$lib/ui/strings';
	import Download from '@lucide/svelte/icons/download';
	import { findIssueStatus, matchesIssueViewFilter } from '$lib/services/issue-view-filter';
	import AssigneeAvatar from '$lib/ui/AssigneeAvatar.svelte';
	import { buildBasicIdMap, formatBasicIssueId } from '$lib/ui/issue-id';

	const { issues, filter, editor, config, ui } = getStores();
	const basicIds = $derived(buildBasicIdMap(issues.byId.values()));

	type SortKey = 'id' | 'title' | 'updated_date' | 'status';
	type SortDir = 'asc' | 'desc';

	let sortKey = $state<SortKey>('title');
	let sortDir = $state<SortDir>('asc');

	const sortedRows = $derived(
		Array.from(issues.byId.values())
			.filter((li) => matchesIssueViewFilter(li, filter.filter, config.config?.statuses))
			.slice()
			.sort((a, b) => {
				const dir = sortDir === 'asc' ? 1 : -1;
				switch (sortKey) {
					case 'id':
						return (
							formatBasicIssueId(a.issue.id, basicIds).localeCompare(
								formatBasicIssueId(b.issue.id, basicIds),
								undefined,
								{ numeric: true }
							) * dir
						);
					case 'title':
						return (
							a.issue.fields.title.localeCompare(b.issue.fields.title, undefined, {
								numeric: true
							}) * dir
						);
					case 'status':
						return (
							statusName(a.issue.fields.status).localeCompare(
								statusName(b.issue.fields.status),
								undefined,
								{
									numeric: true
								}
							) * dir
						);
					case 'updated_date':
						return (
							a.issue.fields.updatedDate.localeCompare(b.issue.fields.updatedDate, undefined, {
								numeric: true
							}) * dir
						);
				}
			})
	);

	function statusName(status: string): string {
		return findIssueStatus(config.config?.statuses, status)?.name ?? status;
	}

	const groupBy = $derived(filter.filter.groupBy ?? 'none');

	const groups = $derived.by(() => {
		if (groupBy === 'sprint') {
			const sprintIssues = Array.from(issues.byId.values()).filter(
				(li) => li.issue.fields.issueType === 'sprint'
			);
			const definedGroups = sprintIssues
				.sort((a, b) =>
					a.issue.fields.title.localeCompare(b.issue.fields.title, undefined, { numeric: true })
				)
				.map((s) => ({
					id: `sprint-${s.issue.id}`,
					title: s.issue.fields.title,
					match: (issue: import('$lib/types').Issue) =>
						issue.fields.relations.some((r) => r.id === s.issue.id) ||
						s.issue.fields.relations.some((r) => r.id === issue.id)
				}));
			return [...definedGroups, { id: 'unassigned', title: 'Sin Asignar', match: () => true }];
		}
		if (groupBy === 'epic') {
			const epicIssues = Array.from(issues.byId.values()).filter(
				(li) => li.issue.fields.issueType === 'epic'
			);
			const definedGroups = epicIssues
				.sort((a, b) =>
					a.issue.fields.title.localeCompare(b.issue.fields.title, undefined, { numeric: true })
				)
				.map((e) => ({
					id: `epic-${e.issue.id}`,
					title: e.issue.fields.title,
					match: (issue: import('$lib/types').Issue) =>
						issue.fields.relations.some((r) => r.id === e.issue.id) ||
						e.issue.fields.relations.some((r) => r.id === issue.id)
				}));
			return [...definedGroups, { id: 'unassigned', title: 'Sin Asignar', match: () => true }];
		}
		return [{ id: 'all', title: 'Todos los Problemas', match: () => true }];
	});

	const groupedRows = $derived.by(() => {
		const result: Record<string, typeof sortedRows> = {};
		for (const g of groups) {
			result[g.id] = [];
		}

		for (const li of sortedRows) {
			const group =
				groupBy !== 'none'
					? groups.find((g) => g.id !== 'unassigned' && g.match(li.issue)) ||
						groups[groups.length - 1]
					: groups[0];

			if (group) {
				result[group.id].push(li);
			}
		}
		return result;
	});

	const rows = $derived.by(() => {
		const result: typeof sortedRows = [];
		for (const g of groups) {
			const gRows = groupedRows[g.id] ?? [];
			result.push(...gRows);
		}
		return result;
	});

	let currentPage = $state(1);
	const pageSize = 50;

	import { untrack } from 'svelte';
	$effect(() => {
		// Reset page to 1 when filter changes
		void filter.filter;
		untrack(() => {
			currentPage = 1;
		});
	});

	const total = $derived(issues.issues.length);
	const filteredCount = $derived(rows.length);
	const totalPages = $derived(Math.max(1, Math.ceil(filteredCount / pageSize)));

	const paginatedRows = $derived(rows.slice((currentPage - 1) * pageSize, currentPage * pageSize));

	const paginatedGroupedRows = $derived.by(() => {
		const result: Record<string, typeof sortedRows> = {};
		for (const g of groups) {
			result[g.id] = [];
		}
		for (const li of paginatedRows) {
			const group =
				groupBy !== 'none'
					? groups.find((g) => g.id !== 'unassigned' && g.match(li.issue)) ||
						groups[groups.length - 1]
					: groups[0];
			if (group) {
				result[group.id].push(li);
			}
		}
		return result;
	});

	function toggleSort(k: SortKey): void {
		if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		else {
			sortKey = k;
			sortDir = 'asc';
		}
	}

	function open(id: string): void {
		editor.open(id);
	}

	function exportGroup(groupId: string): void {
		const gRows = groupedRows[groupId] ?? [];
		if (gRows.length === 0) return;
		const issuesToExport = gRows.map((li) => li.issue);
		ui.openExport({ type: 'issues', data: issuesToExport });
	}

	function ariaSortFor(k: SortKey): 'ascending' | 'descending' | 'none' {
		if (sortKey !== k) return 'none';
		return sortDir === 'asc' ? 'ascending' : 'descending';
	}

	function onRowKeydown(e: KeyboardEvent, globalIdx: number): void {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			const li = paginatedRows[globalIdx];
			if (li) open(li.issue.id);
			return;
		}
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const delta = e.key === 'ArrowDown' ? 1 : -1;
			const nextIdx = Math.max(0, Math.min(paginatedRows.length - 1, globalIdx + delta));
			const next = paginatedRows[nextIdx];
			if (next) {
				void focusRow(next.issue.id);
			}
		}
	}

	async function focusRow(id: string, preventScroll = false): Promise<void> {
		await tick();
		const el = document.querySelector<HTMLElement>(`[data-row-id="${id}"]`);
		el?.focus({ preventScroll });
	}

	onMount(() => {
		if (paginatedRows.length > 0) {
			void focusRow(paginatedRows[0].issue.id, true);
		}
	});
</script>

<div class="px-4 py-4 sm:px-6 lg:px-10" data-testid="list-view">
	<div
		class="mb-2 flex items-center justify-between text-xs text-muted-foreground"
		class:sr-only={filteredCount === total}
	>
		<span data-testid="list-view-count" class="tabular-nums">
			{t('list.countPill', { filtered: filteredCount, total: total })}
		</span>
	</div>

	<div class="overflow-x-auto rounded-xl border border-border bg-surface">
		<table class="w-full text-left text-sm md:whitespace-nowrap">
			<thead
				class="border-b border-border bg-foreground/3 text-xs font-semibold text-muted-foreground"
			>
				<tr>
					<th aria-sort={ariaSortFor('id')} class="hidden px-4 py-3 font-semibold sm:table-cell">
						<button
							type="button"
							class="flex min-h-11 items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none md:min-h-0"
							onclick={() => toggleSort('id')}
						>
							{t('list.headers.id')}
							{#if sortKey === 'id'}<span aria-hidden="true">{sortDir === 'asc' ? '▲' : '▼'}</span
								>{/if}
						</button>
					</th>
					<th aria-sort={ariaSortFor('title')} class="px-4 py-3 font-semibold">
						<button
							type="button"
							class="flex min-h-11 items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none md:min-h-0"
							onclick={() => toggleSort('title')}
						>
							{t('list.headers.title')}
							{#if sortKey === 'title'}<span aria-hidden="true"
									>{sortDir === 'asc' ? '▲' : '▼'}</span
								>{/if}
						</button>
					</th>
					<th class="hidden px-4 py-3 font-semibold md:table-cell">{t('list.headers.type')}</th>
					<th
						aria-sort={ariaSortFor('status')}
						class="hidden px-4 py-3 font-semibold md:table-cell"
					>
						<button
							type="button"
							class="flex min-h-11 items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none md:min-h-0"
							onclick={() => toggleSort('status')}
						>
							{t('list.headers.status')}
							{#if sortKey === 'status'}<span aria-hidden="true"
									>{sortDir === 'asc' ? '▲' : '▼'}</span
								>{/if}
						</button>
					</th>
					<th class="hidden px-4 py-3 font-semibold md:table-cell">{t('list.headers.assignee')}</th>
					<th class="hidden px-4 py-3 font-semibold md:table-cell">{t('list.headers.labels')}</th>
					<th
						aria-sort={ariaSortFor('updated_date')}
						class="hidden px-4 py-3 font-semibold md:table-cell"
					>
						<button
							type="button"
							class="flex min-h-11 items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none md:min-h-0"
							onclick={() => toggleSort('updated_date')}
						>
							{t('list.headers.updated')}
							{#if sortKey === 'updated_date'}<span aria-hidden="true"
									>{sortDir === 'asc' ? '▲' : '▼'}</span
								>{/if}
						</button>
					</th>
				</tr>
			</thead>
			{#each groups as group (group.id)}
				{@const groupRows = paginatedGroupedRows[group.id] ?? []}
				{#if groupBy !== 'none' && (groupRows.length > 0 || (group.id !== 'unassigned' && (groupedRows[group.id]?.length ?? 0) > 0))}
					<tbody class="bg-surface-dark border-b border-border">
						<tr>
							<td colspan="7" class="px-4 py-2 text-sm font-bold text-foreground">
								<div class="flex items-center justify-between gap-2">
									<div class="min-w-0 truncate">
										{group.title}
										<span
											class="ml-2 text-xs font-normal text-muted-foreground tabular-nums opacity-70"
											>({groupRows.length})</span
										>
									</div>
									<button
										type="button"
										class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none md:min-h-0"
										onclick={() => exportGroup(group.id)}
										aria-label={t('common.exportGroup', { default: 'Exportar grupo' }) ??
											'Exportar grupo'}
									>
										<Download class="h-3 w-3" aria-hidden="true" />
										{t('common.export', { default: 'Exportar' }) ?? 'Exportar'}
									</button>
								</div>
							</td>
						</tr>
					</tbody>
				{/if}
				<tbody class="divide-y divide-border">
					{#each groupRows as li (li.issue.id)}
						{@const status = findIssueStatus(config.config?.statuses, li.issue.fields.status)}
						{@const userId = li.issue.fields.assignee}
						{@const userName =
							config.config?.users?.find((user) => user.id === userId)?.name || userId}
						{@const displayId = formatBasicIssueId(li.issue.id, basicIds, true)}
						<tr
							class="cursor-pointer text-foreground transition-colors duration-[var(--motion-fast)] hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none focus-visible:ring-inset"
							tabindex="0"
							role="button"
							data-row-id={li.issue.id}
							aria-label={t('list.rowAria', { id: displayId, title: li.issue.fields.title })}
							onclick={() => open(li.issue.id)}
							onkeydown={(e) =>
								onRowKeydown(
									e,
									paginatedRows.findIndex((r) => r.issue.id === li.issue.id)
								)}
						>
							<td
								class="hidden px-4 py-3 font-mono text-xs text-muted-foreground tabular-nums sm:table-cell"
								>{displayId}</td
							>
							<td
								class="px-4 py-3 font-medium [overflow-wrap:anywhere] whitespace-normal md:min-w-44 lg:min-w-56"
							>
								<span class="block">{li.issue.fields.title}</span>
								<div
									class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal md:hidden"
								>
									<span class="font-mono text-muted-foreground tabular-nums sm:hidden"
										>{displayId}</span
									>
									<span
										class="inline-flex max-w-40 items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold text-foreground"
										style:background-color={status
											? `color-mix(in srgb, ${status.color} 18%, var(--surface))`
											: 'var(--background)'}
									>
										{#if status}<span
												class="h-1.5 w-1.5 shrink-0 rounded-full"
												style:background-color={status.color}
												aria-hidden="true"
											></span>{/if}
										<span class="truncate">{status?.name ?? li.issue.fields.status}</span>
									</span>
									<span
										class="rounded bg-foreground/5 px-1.5 py-0.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
										>{li.issue.fields.issueType}</span
									>
									{#if userName}
										<span class="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
											<AssigneeAvatar name={userName} identity={userId} />
											<span class="max-w-28 truncate">{userName}</span>
										</span>
									{/if}
								</div>
							</td>
							<td class="hidden px-4 py-3 md:table-cell"
								><span
									class="rounded bg-foreground/5 px-2 py-0.5 text-[10px] font-bold tracking-widest text-muted-foreground uppercase"
									>{li.issue.fields.issueType}</span
								></td
							>
							<td class="hidden px-4 py-3 md:table-cell">
								<span
									class="inline-flex max-w-52 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold"
									style:background-color={status
										? `color-mix(in srgb, ${status.color} 18%, var(--surface))`
										: 'var(--background)'}
								>
									{#if status}<span
											class="h-1.5 w-1.5 shrink-0 rounded-full"
											style:background-color={status.color}
											aria-hidden="true"
										></span>{/if}
									<span class="truncate" title={status?.name ?? li.issue.fields.status}
										>{status?.name ?? li.issue.fields.status}</span
									>
								</span>
							</td>
							<td
								class="hidden px-4 py-2.5 md:table-cell"
								aria-label={userName ? undefined : t('formFields.assigneePlaceholder')}
							>
								<span class="inline-flex items-center gap-2">
									<AssigneeAvatar name={userName} identity={userId} />
									{#if userName}
										<span class="max-w-36 truncate" title={userName}>{userName}</span>
									{/if}
								</span>
							</td>
							<td class="hidden px-4 py-3 md:table-cell">
								{#each li.issue.fields.labels as l (l)}
									<span
										class="mr-1 rounded border border-border px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-muted-foreground uppercase"
										>{l}</span
									>
								{/each}
							</td>
							<td
								class="hidden px-4 py-2.5 font-mono text-xs text-muted-foreground tabular-nums md:table-cell"
								>{li.issue.fields.updatedDate}</td
							>
						</tr>
					{/each}
					{#if groupRows.length === 0 && (groupBy === 'none' || group.id !== 'unassigned')}
						<tr>
							<td colspan="7" class="py-12 text-center font-medium text-muted-foreground italic"
								>{t('list.empty')}</td
							>
						</tr>
					{/if}
				</tbody>
			{/each}
		</table>
	</div>

	{#if totalPages > 1}
		<div class="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
			<span class="text-muted-foreground tabular-nums">
				{t('list.pageCount', { page: currentPage, total: totalPages })}
			</span>
			<div class="flex items-center gap-2">
				<button
					type="button"
					class="min-h-11 rounded-md border border-border bg-background px-3 py-2 text-foreground transition-colors hover:bg-surface disabled:opacity-50 disabled:hover:bg-background md:min-h-0 md:py-1"
					disabled={currentPage <= 1}
					onclick={() => currentPage--}
				>
					{t('common.previous', { default: 'Previous' })}
				</button>
				<button
					type="button"
					class="min-h-11 rounded-md border border-border bg-background px-3 py-2 text-foreground transition-colors hover:bg-surface disabled:opacity-50 disabled:hover:bg-background md:min-h-0 md:py-1"
					disabled={currentPage >= totalPages}
					onclick={() => currentPage++}
				>
					{t('common.next', { default: 'Next' })}
				</button>
			</div>
		</div>
	{/if}
</div>
