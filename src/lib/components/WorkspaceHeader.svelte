<script lang="ts">
	import type { Snippet } from 'svelte';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { getStores } from '$lib/state';
	import { findIssueStatus } from '$lib/services/issue-view-filter';
	import { t } from '$lib/ui/strings';
	import FilterBar from './FilterBar.svelte';

	let { actions }: { actions: Snippet } = $props();
	const { view, issues, templates, config, filter } = getStores();

	const statuses = $derived(config.config?.statuses ?? []);
	const status = $derived(filter.filter.status ?? '');
	const statusId = $derived(findIssueStatus(statuses, status)?.id ?? status);
	const types = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from the current stores.
		const names = new Map(templates.templates.map((template) => [template.id, template.name]));
		for (const { issue } of issues.byId.values()) {
			const type = issue.fields.issueType;
			if (!names.has(type)) names.set(type, type);
		}
		return Array.from(names, ([id, name]) => ({ id, name }));
	});
	const assignees = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from the current stores.
		const names = new Map(config.config?.users?.map(({ id, name }) => [id, name]));
		for (const { issue } of issues.byId.values()) {
			const user = issue.fields.assignee;
			if (user && !names.has(user)) names.set(user, user);
		}
		return Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) =>
			a.name.localeCompare(b.name)
		);
	});
</script>

<section class="px-4 pt-5 sm:px-6 lg:px-10" aria-labelledby="workspace-view-title">
	<div class="mb-3 flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
		<h1
			id="workspace-view-title"
			class="font-display text-3xl font-bold tracking-tight lg:text-4xl"
		>
			{t(`leftrail.view.${view.view}`)}
		</h1>
		<p class="ml-auto text-sm text-muted-foreground tabular-nums min-[72rem]:order-last">
			{t('common.issueCount', { n: issues.issues.length })}
		</p>
		<div class="min-w-0 basis-full min-[72rem]:flex-1 min-[72rem]:basis-auto">
			{@render actions()}
		</div>
	</div>
	<div
		class="grid grid-cols-2 items-end gap-2.5 sm:flex sm:flex-wrap"
		data-testid="workspace-filters"
	>
		{@render selectFilter('type', t('filter.typeLabel'), filter.filter.type ?? '', types)}
		{@render selectFilter('status', t('filter.statusLabel'), statusId, statuses)}
		{@render selectFilter(
			'assignee',
			t('filter.assigneeLabel'),
			filter.filter.assignee ?? '',
			assignees
		)}
		<label class="filter-label min-w-0 sm:w-56">
			<span class="sm:sr-only">{t('filter.searchLabel')}</span>
			<span class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2"
					aria-hidden="true"
				/>
				<input
					type="search"
					class="filter-control pl-8"
					value={filter.filter.q ?? ''}
					placeholder={t('filter.searchLabel')}
					oninput={(event) => filter.set({ q: event.currentTarget.value || undefined })}
				/>
			</span>
		</label>
		<details class="group col-span-2 sm:open:basis-full">
			<summary
				class="filter-control flex w-fit cursor-pointer list-none items-center gap-2 px-3 [&::-webkit-details-marker]:hidden"
			>
				<SlidersHorizontal class="h-4 w-4" aria-hidden="true" />
				{t('filter.moreFilters')}
				<ChevronDown
					class="h-4 w-4 transition-transform duration-[var(--motion-fast)] group-open:rotate-180"
					aria-hidden="true"
				/>
			</summary>
			<div class="mt-2 w-full rounded-xl border border-border bg-surface p-3 sm:mt-0">
				<FilterBar secondary />
			</div>
		</details>
	</div>
</section>

{#snippet selectFilter(
	key: 'type' | 'status' | 'assignee',
	label: string,
	value: string,
	options: readonly { id: string; name: string }[]
)}
	<label class="filter-label select-filter">
		<span>{label}</span>
		<select
			class="filter-control min-w-0 px-2.5"
			{value}
			onchange={(event) => filter.set({ [key]: event.currentTarget.value || undefined })}
		>
			<option value="">{t('common.all')}</option>
			{#if value && !options.some((option) => option.id === value)}
				<option {value}>{value}</option>
			{/if}
			{#each options as option (option.id)}
				<option value={option.id}>{option.name}</option>
			{/each}
		</select>
	</label>
{/snippet}

<style>
	.filter-label {
		display: grid;
		gap: 0.25rem;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted-foreground);
	}

	.filter-control {
		width: 100%;
		min-height: 2.75rem;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--foreground);
		font-size: 0.875rem;
		font-weight: 500;
		transition: border-color var(--motion-fast) var(--ease-out);
	}

	.filter-control:hover {
		border-color: color-mix(in srgb, var(--foreground) 25%, var(--border));
	}

	.filter-control:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}

	summary.filter-control {
		width: fit-content;
	}

	@media (width >= 40rem) {
		.filter-control {
			min-height: 2.25rem;
		}

		.select-filter {
			display: flex;
			align-items: center;
			gap: 0.375rem;
			min-width: 0;
			max-width: 14rem;
			padding-inline-start: 0.75rem;
			border: 1px solid var(--border);
			border-radius: var(--radius-sm);
			background: var(--surface);
			font-size: 0.875rem;
			font-weight: 500;
		}

		.select-filter .filter-control {
			width: 7rem;
			max-width: 10rem;
			min-height: calc(2.25rem - 2px);
			padding-inline-start: 0;
			border: 0;
			background: transparent;
			font-weight: 600;
		}

		@supports (field-sizing: content) {
			.select-filter .filter-control {
				width: auto;
				field-sizing: content;
			}
		}

		.select-filter:focus-within {
			outline: 2px solid var(--primary);
			outline-offset: 2px;
		}

		.select-filter .filter-control:focus-visible {
			outline: none;
		}
	}
</style>
