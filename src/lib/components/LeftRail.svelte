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
	import { getStores } from '$lib/state';

	const stores = getStores();
	let { modal = false }: { modal?: boolean } = $props();
	let rail: HTMLElement | undefined = $state();

	const viewTabs = $derived([
		{ id: 'list', label: t('leftrail.view.list') },
		{ id: 'kanban', label: t('leftrail.view.kanban') },
		{ id: 'gantt', label: t('leftrail.view.gantt') },
		{ id: 'graph', label: t('leftrail.view.graph') }
	] as const);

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
			rail.querySelectorAll<HTMLElement>('button:not(:disabled), summary')
		).filter((control) => control.getClientRects().length > 0);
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

	function onViewChange(id: string): void {
		if (id === 'list' || id === 'kanban' || id === 'gantt' || id === 'graph') {
			closeMobileNav();
			stores.view.setView(id);
		}
	}

	function reviewFirstWarning(): void {
		if (firstWarningId !== null) {
			stores.editor.open(firstWarningId);
			closeMobileNav();
		}
	}
</script>

<svelte:window onkeydown={onRailKeydown} />

{#if mobileOpen}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm transition-opacity md:hidden"
		onclick={closeMobileNav}
	></div>
{/if}

<aside
	bind:this={rail}
	id={stores.view.view === 'graph' ? undefined : 'workspace-sidebar'}
	data-testid="leftrail"
	role={modal ? 'dialog' : undefined}
	aria-modal={modal || undefined}
	aria-label={t('leftrail.ariaLabel')}
	class="fixed top-0 bottom-0 left-0 z-50 flex h-screen w-[var(--leftrail-width)] shrink-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain border-r border-border bg-surface p-4 transition-transform duration-[var(--motion-base)] ease-out md:sticky md:top-[var(--topbar-height)] md:z-20 md:h-[calc(100vh-var(--topbar-height))] {showInlineFilters
		? 'gap-1 px-3 md:w-[13.25rem] md:py-4'
		: 'gap-4'} {mobileOpen
		? 'translate-x-0 shadow-2xl'
		: '-translate-x-full md:shadow-none'} {stores.ui.sidebarCollapsed
		? 'md:hidden'
		: 'md:translate-x-0'} {showInlineFilters && !mobileOpen ? 'invisible md:visible' : ''}"
>
	<div class="flex items-center gap-2 md:hidden">
		<h2 class="flex-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
			{t('leftrail.viewsHeading')}
		</h2>
		<IconButton label={t('common.close')} data-workspace-close onclick={closeMobileNav}>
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

	<div class="flex flex-col gap-1">
		{#each viewTabs as tab (tab.id)}
			<button
				type="button"
				aria-current={stores.view.view === tab.id ? 'page' : undefined}
				class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {showInlineFilters
					? 'min-h-11 text-base font-medium md:min-h-9'
					: 'text-sm font-semibold'} {stores.view.view === tab.id
					? showInlineFilters
						? 'bg-muted text-foreground'
						: 'bg-primary text-primary-foreground'
					: showInlineFilters
						? 'hover:bg-muted'
						: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
				onclick={() => {
					onViewChange(tab.id);
				}}
			>
				<span>{tab.label}</span>
			</button>
		{/each}
	</div>
	{#if !showInlineFilters && stores.templates.templates.length > 0}
		<h2 class="mt-4 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
			{t('leftrail.trackersHeading')}
		</h2>
		{@render trackerButtons()}
	{/if}

	{#snippet trackerButtons()}
		<div class="flex flex-col gap-1">
			{#each stores.templates.templates as tmpl (tmpl.id)}
				{@const active = stores.view.view === 'list' && stores.filter.filter.type === tmpl.id}
				<button
					type="button"
					aria-pressed={active}
					class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {active
						? 'bg-primary text-primary-foreground'
						: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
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

	<h2
		class={showInlineFilters
			? 'sr-only'
			: 'mt-4 text-[11px] font-bold tracking-widest text-muted-foreground uppercase'}
	>
		{t('leftrail.planningHeading')}
	</h2>
	<div class="flex flex-col gap-1">
		<button
			type="button"
			class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {stores
				.view.view === 'backlog'
				? 'bg-primary text-primary-foreground'
				: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
			onclick={() => {
				stores.view.setView('backlog');
				closeMobileNav();
			}}
		>
			<span>{t('leftrail.view.backlog')}</span>
		</button>
		<button
			type="button"
			class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {stores
				.view.view === 'sprint'
				? 'bg-primary text-primary-foreground'
				: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
			onclick={() => {
				stores.view.setView('sprint');
				closeMobileNav();
			}}
		>
			<span>{t('leftrail.view.sprint')}</span>
		</button>
	</div>

	<h2
		class={showInlineFilters
			? 'sr-only'
			: 'mt-4 text-[11px] font-bold tracking-widest text-muted-foreground uppercase'}
	>
		{t('leftrail.docsHeading', { default: 'Documentation' })}
	</h2>
	<div class="flex flex-col gap-1">
		<button
			type="button"
			class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {stores
				.view.view === 'wiki'
				? 'bg-primary text-primary-foreground'
				: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
			onclick={() => {
				stores.view.setView('wiki');
				closeMobileNav();
			}}
		>
			<span>{t('leftrail.view.wiki', { default: 'Wiki' })}</span>
		</button>
		<button
			type="button"
			class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {stores
				.view.view === 'adr'
				? 'bg-primary text-primary-foreground'
				: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
			onclick={() => {
				stores.view.setView('adr');
				closeMobileNav();
			}}
		>
			<span>{t('leftrail.view.adr', { default: 'ADRs' })}</span>
		</button>
		<button
			type="button"
			class="flex cursor-pointer items-center justify-start gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors duration-[var(--motion-fast)] ease-out focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none {stores
				.view.view === 'todo'
				? 'bg-primary text-primary-foreground'
				: 'text-muted-foreground hover:bg-muted hover:text-foreground'}"
			onclick={() => {
				stores.view.setView('todo');
				closeMobileNav();
			}}
		>
			<span>{t('leftrail.view.todo', { default: 'To-Do List' })}</span>
		</button>
	</div>

	{#if showInlineFilters && stores.templates.templates.length > 0}
		<details class="mt-4 border-t border-border pt-2">
			<summary
				class="cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary"
			>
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
