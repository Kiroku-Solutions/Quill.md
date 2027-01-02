<script lang="ts">
	import type { View } from '$lib/state/view.svelte';
	import { t } from '$lib/ui/strings';

	const loaders = {
		list: () => import('./ListView.svelte'),
		kanban: () => import('./KanbanView.svelte'),
		graph: () => import('./GraphView.svelte'),
		gantt: () => import('./GanttView.svelte'),
		sprint: () => import('./SprintView.svelte'),
		backlog: () => import('./BacklogView.svelte'),
		todo: () => import('./TodoView.svelte'),
		wiki: () => import('./WikiView.svelte'),
		adr: () => import('./AdrView.svelte')
	};
	let { view }: { view: View } = $props();
	let attempt = $state(0);
	const component = $derived.by(() => {
		void attempt;
		return loaders[view === 'deploy' || view === 'roles' ? 'list' : view]();
	});
</script>

{#await component}
	<p role="status" class="p-4">{t('common.loading')}</p>
{:then { default: ActiveView }}
	<ActiveView />
{:catch}
	<div class="p-4">
		<p role="alert">{t('common.viewLoadError')}</p>
		<button type="button" class="min-h-11 underline" onclick={() => attempt++}
			>{t('common.retryView')}</button
		>
	</div>
{/await}
