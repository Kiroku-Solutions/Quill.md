<script lang="ts">
	import { getStores } from '$lib/state';
	import { t } from '$lib/ui/strings';
	let { secondary = false }: { secondary?: boolean } = $props();

	const { filter } = getStores();

	const statuses = $derived(stores_filter_statuses());

	// Re-export: use a helper so we can read stores.config reactively.
	function stores_filter_statuses(): readonly string[] {
		// Read the active config — fall back to [] when not yet loaded.
		const cfg = (getStores() as unknown as { config: { config: unknown } }).config.config as {
			statuses?: ReadonlyArray<{ id: string }>;
		} | null;
		return cfg?.statuses?.map((s) => s.id) ?? [];
	}

	const q = $derived(filter.filter.q ?? '');
	const status = $derived(filter.filter.status ?? '');
	const type = $derived(filter.filter.type ?? '');
	const sprintId = $derived(filter.filter.sprintId ?? '');
	const groupBy = $derived(filter.filter.groupBy ?? 'none');

	function update(partial: Partial<typeof filter.filter>): void {
		filter.set({ ...filter.filter, ...partial });
	}

	function clear(): void {
		filter.clear();
	}
</script>

<div
	class={secondary ? 'grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end' : 'flex flex-col gap-4'}
>
	{#if !secondary}
		<label class="flex flex-col gap-1.5">
			<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
				>{t('filter.searchLabel')}</span
			>
			<input
				type="search"
				class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground transition-shadow focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
				placeholder={t('filter.searchPlaceholder')}
				value={q}
				oninput={(e) => update({ q: e.currentTarget.value || undefined })}
			/>
		</label>
	{/if}

	<label class="flex flex-col gap-1.5">
		<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
			>{t('filter.statusCategoryLabel', { default: 'Status Category' })}</span
		>
		<div class="relative w-full">
			<select
				class="w-full appearance-none rounded-md border border-border bg-background py-2 pr-10 pl-3 text-sm text-foreground transition-shadow focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
				value={filter.filter.statusCategory ?? (secondary ? 'all' : 'open')}
				onchange={(e) =>
					update({
						statusCategory: (e.currentTarget.value as 'open' | 'closed' | 'all') || undefined
					})}
			>
				<option value="open">{t('filter.statusCategoryOpen', { default: 'Only Open' })}</option>
				<option value="all">{t('common.all')}</option>
				<option value="closed"
					>{t('filter.statusCategoryClosed', { default: 'Only Closed' })}</option
				>
			</select>
			<div
				class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-muted-foreground"
			>
				<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"
					><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"
					></path></svg
				>
			</div>
		</div>
	</label>

	{#if !secondary}
		<label class="flex flex-col gap-1.5">
			<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
				>{t('filter.statusLabel')}</span
			>
			<div class="relative w-full">
				<select
					class="w-full appearance-none rounded-md border border-border bg-background py-2 pr-10 pl-3 text-sm text-foreground transition-shadow focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
					value={status}
					onchange={(e) => update({ status: e.currentTarget.value || undefined })}
				>
					<option value="">{t('common.all')}</option>
					{#each statuses as id (id)}
						<option value={id}>{id}</option>
					{/each}
				</select>
				<div
					class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-muted-foreground"
				>
					<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"
						><path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M19 9l-7 7-7-7"
						></path></svg
					>
				</div>
			</div>
		</label>

		<label class="flex flex-col gap-1.5">
			<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
				>{t('filter.typeLabel')}</span
			>
			<input
				type="text"
				class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground transition-shadow focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
				placeholder={t('filter.typePlaceholder')}
				value={type}
				oninput={(e) => update({ type: e.currentTarget.value || undefined })}
			/>
		</label>
	{/if}

	<label class="flex flex-col gap-1.5">
		<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
			>{t('kanban.sprintLabel', { default: 'Sprint ID' })}</span
		>
		<input
			type="text"
			class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder-muted-foreground transition-shadow focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
			placeholder={t('filter.sprintPlaceholder')}
			value={sprintId}
			oninput={(e) => update({ sprintId: e.currentTarget.value || undefined })}
		/>
	</label>

	<label class="flex flex-col gap-1.5">
		<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
			>{t('filter.viewLevel')}</span
		>
		<div class="relative w-full">
			<select
				class="w-full appearance-none rounded-md border border-border bg-background py-2 pr-10 pl-3 text-sm text-foreground transition-shadow focus:border-transparent focus:ring-2 focus:ring-primary focus:outline-none"
				value={groupBy}
				onchange={(e) =>
					update({
						groupBy:
							(e.currentTarget.value as 'none' | 'sprint' | 'epic') === 'none'
								? undefined
								: (e.currentTarget.value as 'none' | 'sprint' | 'epic')
					})}
			>
				<option value="none">{t('filter.flat')}</option>
				<option value="sprint">{t('filter.groupBySprint')}</option>
				<option value="epic">{t('filter.groupByEpic')}</option>
			</select>
			<div
				class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-muted-foreground"
			>
				<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"
					><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"
					></path></svg
				>
			</div>
		</div>
	</label>

	<button
		type="button"
		class="mt-1 w-fit text-[11px] font-bold tracking-widest text-muted-foreground uppercase transition-colors hover:text-foreground {secondary
			? 'min-h-9 rounded-md px-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'
			: ''}"
		onclick={clear}
	>
		{t('filter.clearButton')}
	</button>
</div>
