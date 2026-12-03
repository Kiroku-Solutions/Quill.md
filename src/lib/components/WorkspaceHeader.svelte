<script lang="ts">
	import type { Snippet } from 'svelte';
	import { getStores } from '$lib/state';
	import { t } from '$lib/ui/strings';
	import FilterBar from './FilterBar.svelte';

	let { actions }: { actions: Snippet } = $props();
	const { view, issues } = getStores();
</script>

<section class="px-4 pt-5 sm:px-6 lg:px-10" aria-labelledby="workspace-view-title">
	<div class="mb-3 flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
		<h1
			id="workspace-view-title"
			class="font-display text-3xl font-bold tracking-tight lg:text-4xl"
		>
			{t('leftrail.view.' + view.view)}
		</h1>
		<p class="ml-auto text-sm text-muted-foreground tabular-nums min-[72rem]:order-last">
			{t('common.issueCount', { n: issues.issues.length })}
		</p>
		<div class="min-w-0 basis-full min-[72rem]:flex-1 min-[72rem]:basis-auto">
			{@render actions()}
		</div>
	</div>
	<FilterBar />
</section>
