<!--
	TopBar.svelte — sticky top chrome for quill.md (sub-phase 6C,
	ERS §4.1.1 item 1).

	Behaviour:
	  - Sticky at the top, full width, `--topbar-height` high. Subtle
	    bottom border (`border-base-300`) on a `bg-base-200` surface.
	  - Shows app name + version, a mode badge, the current folder name
	    (local) or "Remote repository" (remote), the ThemeToggle, and
	    the settings-panel trigger.
	  - When `mode.proxyWarning` is non-null, mounts the
	    `ProxyWarningBanner` directly below the bar so the CORS-proxy
	    warning is impossible to miss.
	  - Sub-phase 6H wires the settings-icon button to open the
	    `<SettingsPanel />` (slide-in from the right). The "Sign out"
	    action moves into the panel (it's a destructive command that
	    belongs alongside the other settings actions).

	Mode prop:
	  The store exposes only `'home' | 'local' | 'remote'`; the wizard
	  has its own standalone layout and never reaches this component
	  through `AppShell`. The prop type is widened to include `'wizard'`
	  so the `AppShell` API is forward-compatible with sub-phase 6H, but
	  when `mode === 'wizard'` the TopBar simply renders without the
	  left rail (the wizard is a single-column flow).
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import Settings from '@lucide/svelte/icons/settings';
	import MenuIcon from '@lucide/svelte/icons/menu';
	import { Badge, IconButton, Tooltip, Button } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import ProxyWarningBanner from './ProxyWarningBanner.svelte';
	import SettingsPanel from './SettingsPanel.svelte';
	import ThemeToggle from './ThemeToggle.svelte';
	import EnvironmentSwitcher from './EnvironmentSwitcher.svelte';
	import EnvironmentWizardModal from './EnvironmentWizardModal.svelte';
	import { scaffoldEnvironments } from '$lib/services/environments';
	import type { EnvironmentsConfig } from '$lib/types';
	import { getStores } from '$lib/state';
	import Bird from '$lib/assets/Bird.svg';

	export type ShellMode = 'home' | 'local' | 'remote' | 'wizard' | 'editor';

	type Props = {
		mode: ShellMode;
		onCancel?: () => void;
		inert?: boolean;
	};

	let { mode, onCancel, inert = false }: Props = $props();

	const stores = getStores();
	const isGraphWorkspace = $derived(
		(mode === 'local' || mode === 'remote') && stores.view.view === 'graph'
	);

	const folderName = $derived(mode === 'local' ? (stores.mode.activeHandle?.name ?? null) : null);

	function parseRepoName(url: string | null): string | null {
		if (!url) return null;
		try {
			const pathname = new URL(url).pathname;
			const parts = pathname.split('/').filter(Boolean);
			const last = parts.length > 0 ? parts[parts.length - 1] : null;
			return last ? last.replace(/\.git$/, '') : url;
		} catch {
			const match = url.match(/([^/:]+)(?:\.git)?$/);
			return match ? match[1] : url;
		}
	}

	const repoLabel = $derived(
		mode === 'remote'
			? (parseRepoName(stores.mode.remoteUrl) ?? t('topbar.remoteRepository'))
			: null
	);

	const badge = $derived.by(() => {
		switch (mode) {
			case 'local':
				return { label: t('modeBadge.local'), variant: 'success' as const };
			case 'remote':
				return {
					label: stores.mode.isReadOnly ? t('modeBadge.remoteReadOnly') : t('modeBadge.remote'),
					variant: 'warning' as const
				};
			case 'wizard':
				// The 6B Badge primitive does not ship an `info` variant;
				// the closest semantic match is `primary` (active flow).
				return { label: t('modeBadge.setup'), variant: 'primary' as const };
			case 'editor':
				return { label: t('settings.newTemplate'), variant: 'primary' as const };
			default:
				return { label: t('modeBadge.home'), variant: 'ghost' as const };
		}
	});

	const indicatorText = $derived(folderName ?? repoLabel ?? null);

	let envWizardSubmitting = $state(false);

	function toggleSettings(): void {
		stores.ui.toggleSettings();
	}

	async function handleApplyEnvironments(
		envsConfig: EnvironmentsConfig,
		options: { seedFromRoot: boolean }
	): Promise<void> {
		const adapter = stores.mode.localAdapter ?? stores.mode.remoteAdapter;
		const currentCfg = stores.config.config;
		if (!adapter || !currentCfg || stores.mode.isReadOnly || envWizardSubmitting) return;

		envWizardSubmitting = true;
		try {
			const { updatedConfig } = await scaffoldEnvironments(adapter, currentCfg, envsConfig, {
				seedFromRoot: options.seedFromRoot
			});
			await stores.config.save(updatedConfig);
			if (stores.config.status === 'error') return;
			if (stores.mode.mode === 'remote' && stores.mode.commitQueue.active) {
				await stores.mode.commitQueue.flushNow(
					'chore(quill.md): configure project environments [skip ci]'
				);
			}
			stores.environment?.setActiveEnv(envsConfig.default_env);
			await stores.issues.load();
			stores.ui.closeEnvWizard?.();
		} finally {
			envWizardSubmitting = false;
		}
	}

	function handleCancel(): void {
		if (onCancel) {
			onCancel();
		} else {
			void goto(resolve('/'));
		}
	}
</script>

<header
	data-testid="topbar"
	{inert}
	aria-label={t('topbar.ariaLabel')}
	class="sticky top-0 z-30 flex h-[var(--topbar-height)] w-full items-center justify-between gap-2 border-b border-border px-3 sm:gap-3 sm:px-4 md:px-6 {isGraphWorkspace
		? 'bg-background/90 shadow-sm backdrop-blur-md transition-colors duration-[var(--motion-slow)]'
		: 'bg-background'}"
>
	<div class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden sm:gap-3">
		{#if mode === 'local' || mode === 'remote'}
			<div class="-ml-2 flex-shrink-0 sm:mr-1 {stores.ui.sidebarCollapsed ? '' : 'md:hidden'}">
				<IconButton
					label={t('topbar.toggleMobileNav')}
					id="workspace-menu-toggle"
					class="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
					aria-controls="workspace-sidebar"
					aria-expanded={stores.ui.mobileNavOpen}
					onclick={() => {
						if (typeof window !== 'undefined' && window.innerWidth >= 768) {
							stores.ui.toggleSidebarCollapsed();
						} else {
							stores.ui.toggleMobileNav();
						}
					}}
				>
					<MenuIcon class="h-6 w-6" aria-hidden="true" />
				</IconButton>
			</div>
		{/if}

		<a
			href={resolve('/')}
			class="flex shrink-0 items-center gap-3 rounded font-display font-bold tracking-tight hover:opacity-80 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none"
			aria-label={t('app.homeAria')}
		>
			<img src={Bird} alt={t('app.logoAlt')} class="h-7 w-7" />
			<div class="{mode === 'home' ? 'flex' : 'hidden sm:flex'} items-baseline gap-2">
				<span class="text-xl text-foreground">{t('app.name')}</span>
				{#if isGraphWorkspace}
					<span
						class="rounded-full bg-muted/30 px-2 py-0.5 font-sans text-[10px] font-medium text-muted-foreground"
						>{t('app.version')}</span
					>
				{/if}
			</div>
		</a>

		{#if indicatorText && indicatorText !== 'null'}
			<div class="flex min-w-0 items-center gap-3">
				<span class="hidden text-muted-foreground/40 sm:inline">/</span>
				<span
					class="truncate text-sm font-medium {isGraphWorkspace
						? 'text-foreground'
						: 'font-mono text-muted-foreground'}"
					title={indicatorText}
					data-testid="topbar-project-name"
				>
					{indicatorText}
				</span>
			</div>
		{/if}
	</div>

	<div class="flex shrink-0 items-center gap-1 sm:gap-2">
		{#if (mode === 'local' || mode === 'remote') && stores.environment}
			<EnvironmentSwitcher
				enabled={stores.environment.enabled}
				environments={stores.environment.environments}
				activeEnvId={stores.environment.activeEnvId}
				disabled={stores.mode.isReadOnly && !stores.environment.enabled}
				onselect={(envId) => stores.environment?.setActiveEnv(envId)}
				onopenwizard={() => stores.ui.openEnvWizard?.()}
			/>
		{/if}

		{#if !isGraphWorkspace && (mode === 'home' || mode === 'local')}
			<span
				class="{mode === 'local'
					? 'hidden sm:inline-flex'
					: 'inline-flex'} rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-foreground"
				>{badge.label}</span
			>
		{:else if mode === 'local' || mode === 'remote'}
			<span class="hidden sm:inline-flex">
				<Badge variant={badge.variant} size="sm">{badge.label}</Badge>
			</span>
		{:else}
			<Badge variant={badge.variant} size="sm">{badge.label}</Badge>
		{/if}

		<div class="mx-2 hidden h-4 w-px bg-border sm:block"></div>

		<ThemeToggle />

		<Tooltip
			text={t('topbar.settingsTooltip')}
			position="bottom"
			class="[&>span]:hidden sm:[&>span]:right-0 sm:[&>span]:left-auto sm:[&>span]:block sm:[&>span]:translate-x-0"
		>
			<IconButton
				label={t('topbar.openSettings')}
				class="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
				onclick={toggleSettings}
				data-testid="topbar-settings"
			>
				<Settings class="h-5 w-5" aria-hidden="true" />
			</IconButton>
		</Tooltip>

		{#if mode === 'wizard'}
			<Button variant="ghost" size="sm" onclick={handleCancel} data-testid="topbar-wizard-cancel">
				{t('common.cancel')}
			</Button>
		{/if}
	</div>
</header>

{#if stores.mode.proxyWarning}
	<ProxyWarningBanner />
{/if}

<!-- 6H Settings Panel -->
<SettingsPanel />

<EnvironmentWizardModal
	open={Boolean(stores.ui.envWizardOpen)}
	initialConfig={stores.config.config?.environments ?? null}
	hasExistingRootIssues={stores.issues.issues.length > 0}
	submitting={envWizardSubmitting}
	onclose={() => stores.ui.closeEnvWizard?.()}
	onapply={handleApplyEnvironments}
/>
