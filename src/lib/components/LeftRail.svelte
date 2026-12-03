<!--
	LeftRail.svelte — sticky left sidebar for quill.md (sub-phase 6C,
	ERS §4.1.1 item 2).

	Behaviour:
	  - Sticky below the TopBar, `--leftrail-width` wide. Subtle right
	    border (`border-base-300`) on a `bg-base-200` surface.
	  - Contains the view switcher (List / Kanban / Gantt / Graph) as a
	    vertical list, wired to `viewStore.view`.
	  - Embeds the existing `FilterBar` component inside a collapsible
	    panel.
	  - Shows the integrity warning count as a clickable badge.
	  - A "Collapse" toggle hides the sidebar entirely on desktop, leaving
	    a hamburger menu on the TopBar to restore it.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import AlertTriangle from '@lucide/svelte/icons/alert-triangle';
	import { IconButton } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import FilterBar from './FilterBar.svelte';
	import { getStores, type View } from '$lib/state';

	const stores = getStores();
	let { modal = false, inert = false }: { modal?: boolean; inert?: boolean } = $props();
	let rail: HTMLElement | undefined = $state();

	const warningCount = $derived(stores.issues.integrityWarnings.length);
	const firstWarningId = $derived(
		warningCount > 0 ? (stores.issues.integrityWarnings[0]?.issue.id ?? null) : null
	);

	const mobileOpen = $derived(stores.ui.mobileNavOpen);
	const showInlineFilters = $derived(['list', 'kanban', 'gantt'].includes(stores.view.view));
	function closeMobileNav() {
		const restoreFocus = modal;
		stores.ui.closeMobileNav();
		if (restoreFocus) {
			void tick().then(() => document.getElementById('workspace-menu-toggle')?.focus());
		}
	}

	$effect(() => {
		if (modal) rail?.querySelector<HTMLElement>('[data-workspace-close]')?.focus();
	});

	function onRailKeydown(event: KeyboardEvent): void {
		if (!modal || !rail) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			closeMobileNav();
		}
		if (event.key !== 'Tab') return;
		const controls = Array.from(
			rail.querySelectorAll<HTMLElement>(
				'button, summary, a[href], input, select, textarea, [tabindex]'
			)
		).filter(
			(control) =>
				control.tabIndex >= 0 &&
				!control.matches(':disabled') &&
				control.getClientRects().length > 0
		);
		const first = controls[0];
		const last = controls.at(-1);
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last?.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first?.focus();
		}
	}

	function onViewChange(id: View): void {
		closeMobileNav();
		stores.view.setView(id);
	}

	function reviewFirstWarning(): void {
		if (firstWarningId !== null) {
			stores.editor.open(firstWarningId);
			closeMobileNav();
		}
	}
</script>

<svelte:window onkeydown={onRailKeydown} />

{#if modal}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm transition-opacity md:hidden"
		onclick={closeMobileNav}
	></div>
{/if}

<aside
	bind:this={rail}
	{inert}
	id="workspace-sidebar"
	data-testid="leftrail"
	role={modal ? 'dialog' : undefined}
	aria-modal={modal || undefined}
	aria-label={t('leftrail.ariaLabel')}
	class="fixed top-0 bottom-0 left-0 z-50 flex h-dvh w-[min(var(--leftrail-width),calc(100vw-2rem))] shrink-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain border-r border-border bg-surface p-4 transition-transform duration-[var(--motion-base)] ease-out md:sticky md:top-[var(--topbar-height)] md:z-20 md:h-[calc(100vh-var(--topbar-height))] {showInlineFilters
		? 'gap-1 px-3 md:w-[13.25rem] md:py-4'
		: 'gap-4'} {mobileOpen
		? 'translate-x-0 shadow-2xl'
		: '-translate-x-full md:shadow-none'} {stores.ui.sidebarCollapsed
		? 'md:hidden'
		: 'md:translate-x-0'} {!mobileOpen ? 'invisible md:visible' : ''}"
>
	<div class="flex items-center gap-2 md:hidden">
		<h2 class="flex-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
			{t('leftrail.viewsHeading')}
		</h2>
		<IconButton
			label={t('common.close')}
			class="size-11"
			data-workspace-close
			onclick={closeMobileNav}
		>
			<PanelLeftClose class="h-4 w-4" aria-hidden="true" />
		</IconButton>
	</div>

	<div class="hidden items-center gap-2 md:flex">
		<h2 class="flex-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
			{t('leftrail.viewsHeading')}
		</h2>
		<IconButton
			label={t('leftrail.collapseNav')}
			onclick={() => stores.ui.toggleSidebarCollapsed()}
		>
			<PanelLeftClose class="h-4 w-4" aria-hidden="true" />
		</IconButton>
	</div>

	{#snippet viewButtons(views: readonly View[])}
		<div class="flex flex-col gap-1">
			{#each views as view (view)}
				<button
					type="button"
					class="rail-entry"
					class:active={stores.view.view === view}
					aria-current={stores.view.view === view ? 'page' : undefined}
					onclick={() => onViewChange(view)}
				>
					{t(`leftrail.view.${view}`)}
				</button>
			{/each}
		</div>
	{/snippet}

	{@render viewButtons(['list', 'kanban', 'gantt', 'graph'])}
	{#if !showInlineFilters && stores.templates.templates.length > 0}
		<h2 class="rail-heading">{t('leftrail.trackersHeading')}</h2>
		{@render trackerButtons()}
	{/if}

	{#snippet trackerButtons()}
		<div class="flex flex-col gap-1">
			{#each stores.templates.templates as tmpl (tmpl.id)}
				{@const active = stores.view.view === 'list' && stores.filter.filter.type === tmpl.id}
				<button
					type="button"
					aria-pressed={active}
					class="rail-entry"
					class:active
					onclick={() => {
						stores.view.setView('list');
						stores.filter.clear();
						stores.filter.set({ type: tmpl.id });
						closeMobileNav();
					}}
				>
					<span class="h-3 w-3 flex-shrink-0 rounded-full" style="background-color: {tmpl.color}"
					></span>
					<span class="truncate">{tmpl.name}</span>
				</button>
			{/each}
		</div>
	{/snippet}

	<h2 class={showInlineFilters ? 'sr-only' : 'rail-heading'}>{t('leftrail.planningHeading')}</h2>
	{@render viewButtons(['backlog', 'sprint'])}

	<h2 class={showInlineFilters ? 'sr-only' : 'rail-heading'}>{t('leftrail.docsHeading')}</h2>
	{@render viewButtons(['wiki', 'adr', 'todo'])}

	{#if showInlineFilters && stores.templates.templates.length > 0}
		<details class="mt-4 border-t border-border pt-2">
			<summary class="rail-entry category-toggle">
				{t('leftrail.trackersHeading')}
			</summary>
			{@render trackerButtons()}
		</details>
	{/if}

	{#if warningCount > 0 && firstWarningId !== null}
		<button
			type="button"
			class="mt-4 flex w-full cursor-pointer items-center justify-start gap-2 rounded-md border border-warning/20 bg-warning/10 px-3 py-2 text-sm font-semibold text-warning transition-colors hover:bg-warning/20 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none focus-visible:ring-inset"
			onclick={reviewFirstWarning}
			aria-label={t('leftrail.integrityReview', { n: warningCount })}
		>
			<AlertTriangle class="h-4 w-4 shrink-0" aria-hidden="true" />
			<span>
				{t('leftrail.integrityBadge', { n: warningCount })}
			</span>
		</button>
	{/if}

	{#if !showInlineFilters}
		<h2 class="mt-4 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
			{t('leftrail.filtersHeading')}
		</h2>
		<FilterBar />
	{/if}
</aside>

<style>
	:global(html:has(#workspace-sidebar[aria-modal='true'])) {
		overflow: hidden;
	}
	.rail-entry {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding: 0.375rem 0.75rem;
		border-radius: var(--radius-sm);
		color: var(--foreground);
		font-size: 1rem;
		font-weight: 500;
		line-height: 1.375;
		text-align: start;
		cursor: pointer;
		transition: background-color var(--motion-fast) var(--ease-out);
	}
	.rail-entry:hover {
		background: color-mix(in srgb, var(--muted) 55%, var(--surface));
	}
	.rail-entry.active {
		background: var(--muted);
	}
	.rail-entry:focus-visible {
		outline: 2px solid var(--primary);
		outline-offset: -2px;
	}
	.rail-entry.category-toggle {
		display: list-item;
		align-content: center;
	}
	.rail-heading {
		margin-top: 1rem;
		padding-inline: 0.75rem;
		color: var(--muted-foreground);
		font-size: 0.6875rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}
	@media (width >= 48rem) {
		.rail-entry {
			min-height: 2.375rem;
		}
	}
</style>
