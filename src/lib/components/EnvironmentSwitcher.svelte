<!--
	EnvironmentSwitcher.svelte — compact TopBar selector for `.quill.md/envs/`.

	- When environments are NOT enabled, renders a subtle compact button
	  (`+ Environments`) so simple single-board projects stay uncluttered.
	- When environments ARE enabled, renders an active environment pill that
	  opens a dropdown listing all environments (with path & sync policy
	  hints) plus a "+ Manage / Create environments" action.
-->
<script lang="ts">
	import Layers from '@lucide/svelte/icons/layers';
	import Plus from '@lucide/svelte/icons/plus';
	import Settings from '@lucide/svelte/icons/settings';
	import { Badge } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import type { EnvironmentDef } from '$lib/types';

	type Props = {
		enabled: boolean;
		environments: readonly EnvironmentDef[];
		activeEnvId: string | null;
		disabled?: boolean;
		onselect: (envId: string) => void;
		onopenwizard: () => void;
	};

	let {
		enabled,
		environments,
		activeEnvId,
		disabled = false,
		onselect,
		onopenwizard
	}: Props = $props();

	let menuOpen = $state(false);
	let containerEl: HTMLDivElement | null = $state(null);
	const menuHasPopup = 'menu' as const;

	const activeEnv = $derived(
		environments.find((env) => env.id === activeEnvId) ?? environments[0] ?? null
	);

	function toggleMenu(): void {
		if (disabled) return;
		menuOpen = !menuOpen;
	}

	function handleSelect(envId: string): void {
		menuOpen = false;
		onselect(envId);
	}

	function handleOpenWizard(): void {
		menuOpen = false;
		onopenwizard();
	}

	function handleWindowClick(event: MouseEvent): void {
		if (!menuOpen || !containerEl) return;
		if (event.target instanceof Node && !containerEl.contains(event.target)) {
			menuOpen = false;
		}
	}

	function handleWindowKeydown(event: KeyboardEvent): void {
		if (menuOpen && event.key === 'Escape') {
			menuOpen = false;
		}
	}
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

{#if !enabled}
	<button
		type="button"
		{disabled}
		aria-label={t('environments.switcher.ariaLabel')}
		data-testid="environment-switcher-enable"
		class="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill border border-dashed border-border bg-transparent px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:min-h-0 sm:min-w-0 sm:px-3"
		onclick={handleOpenWizard}
	>
		<Plus class="h-3.5 w-3.5" aria-hidden="true" />
		<span class="hidden sm:inline">{t('environments.switcher.enable')}</span>
	</button>
{:else}
	<div class="relative" bind:this={containerEl} data-testid="environment-switcher">
		<button
			type="button"
			{disabled}
			aria-label={t('environments.switcher.ariaLabel')}
			aria-haspopup={menuHasPopup}
			aria-expanded={menuOpen}
			data-testid="environment-switcher-trigger"
			class="inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-border bg-surface px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:min-h-0 sm:gap-2 sm:px-3"
			onclick={toggleMenu}
		>
			<span
				class="inline-block h-2 w-2 shrink-0 rounded-full"
				style="background-color: {activeEnv?.color ?? '#2563eb'};"
				aria-hidden="true"
			></span>
			<span class="max-w-20 truncate sm:max-w-32">
				{activeEnv?.name ?? t('environments.switcher.select')}
			</span>
			<Layers class="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
		</button>

		{#if menuOpen}
			<div
				role="menu"
				aria-label={t('environments.switcher.ariaLabel')}
				data-testid="environment-switcher-menu"
				class="absolute right-0 z-50 mt-2 w-60 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-background p-1.5 shadow-lg sm:w-64"
			>
				<div class="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
					{#each environments as env (env.id)}
						{@const isActive = env.id === activeEnv?.id}
						<button
							type="button"
							role="menuitemradio"
							aria-checked={isActive}
							data-testid="environment-option-{env.id}"
							class="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors sm:min-h-0 {isActive
								? 'bg-primary/10 text-foreground'
								: 'text-foreground hover:bg-muted/70'}"
							onclick={() => handleSelect(env.id)}
						>
							<div class="flex min-w-0 items-center gap-2">
								<span
									class="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
									style="background-color: {env.color ?? '#2563eb'};"
									aria-hidden="true"
								></span>
								<div class="flex min-w-0 flex-col">
									<span class="truncate text-xs font-semibold">{env.name}</span>
									<span class="truncate font-mono text-[10px] text-muted-foreground">
										{env.path}
									</span>
								</div>
							</div>
							<Badge
								variant={env.sync_policy === 'metadata' ? 'primary' : 'outline'}
								size="sm"
								class="shrink-0"
							>
								{env.sync_policy === 'metadata'
									? t('environments.switcher.policyMetadataShort')
									: t('environments.switcher.policyLinkedOnlyShort')}
							</Badge>
						</button>
					{/each}
				</div>

				<div class="mt-1.5 border-t border-border pt-1.5">
					<button
						type="button"
						role="menuitem"
						data-testid="environment-switcher-manage"
						class="flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-primary transition-colors hover:bg-primary/10 sm:min-h-0"
						onclick={handleOpenWizard}
					>
						<Settings class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						<span>{t('environments.switcher.manage')}</span>
					</button>
				</div>
			</div>
		{/if}
	</div>
{/if}
