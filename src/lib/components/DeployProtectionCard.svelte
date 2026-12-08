<!--
	DeployProtectionCard.svelte — guides users deploying on Vercel or Cloudflare
	to prevent unnecessary preview / worker builds on the Quill.md edit branch,
	and offers one-click automatic generation of the required config/ignore files.

	Two display modes:
	  - `banner`: shown automatically in Remote Mode immediately after Quill.md
	              creates a brand-new `quill-md` branch via PAT.
	  - `page`  : full navigable section (`view === 'deploy'`) reachable anytime
	              from the LeftRail or SettingsPanel if the user switches deploy
	              providers later.
-->
<script lang="ts">
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Cloud from '@lucide/svelte/icons/cloud';
	import Triangle from '@lucide/svelte/icons/triangle';
	import Copy from '@lucide/svelte/icons/copy';
	import Check from '@lucide/svelte/icons/check';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import X from '@lucide/svelte/icons/x';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import { Alert, Badge, Button, Card, IconButton } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { getStores } from '$lib/state';
	import {
		applyDeployProtection,
		buildCloudflareSkipScript,
		buildVercelConfig,
		getCloudflareBuildCommand,
		getVercelIgnoreCommand,
		resolveTargetBranch,
		type DeployProvider
	} from '$lib/services/deploy-protection';

	type Props = {
		variant?: 'banner' | 'page';
		ondismiss?: () => void;
	};

	let { variant = 'page', ondismiss }: Props = $props();

	const stores = getStores();

	let provider = $state<DeployProvider>('vercel');
	let busy = $state(false);
	let copiedKey = $state<string | null>(null);
	let status = $state<{ kind: 'success' | 'error'; message: string } | null>(null);

	const branch = $derived(
		resolveTargetBranch(stores.mode.editBranch ?? stores.config.config?.remote?.edit_branch)
	);
	const activeAdapter = $derived(stores.mode.localAdapter ?? stores.mode.remoteAdapter);
	const canWrite = $derived(Boolean(activeAdapter) && !stores.mode.isReadOnly);

	const vercelJsonPreview = $derived(buildVercelConfig(branch));
	const vercelCommand = $derived(getVercelIgnoreCommand(branch));
	const cloudflareScriptPreview = $derived(buildCloudflareSkipScript(branch));
	const cloudflareCommand = $derived(getCloudflareBuildCommand());

	function selectProvider(next: DeployProvider): void {
		provider = next;
		status = null;
	}

	async function copyText(key: string, value: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(value);
			copiedKey = key;
			setTimeout(() => {
				if (copiedKey === key) copiedKey = null;
			}, 1800);
		} catch {
			// Clipboard API may be unavailable in restricted contexts.
		}
	}

	async function generateConfig(): Promise<void> {
		if (!activeAdapter || stores.mode.isReadOnly || busy) return;
		busy = true;
		status = null;
		try {
			const queue = stores.mode.mode === 'remote' ? stores.mode.commitQueue : null;
			const result = await applyDeployProtection(activeAdapter, provider, branch, queue);
			const filesLabel = result.files.join(', ');
			status = {
				kind: 'success',
				message: result.flushed
					? t('deployProtection.successCommitted', { branch: result.branch, files: filesLabel })
					: t('deployProtection.successLocal', { files: filesLabel })
			};
		} catch (cause) {
			status = {
				kind: 'error',
				message: t('deployProtection.errorGeneric', {
					msg: cause instanceof Error ? cause.message : String(cause)
				})
			};
		} finally {
			busy = false;
		}
	}

	function openFullView(): void {
		stores.view.setView('deploy');
		ondismiss?.();
	}
</script>

<section
	class={variant === 'page'
		? 'mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-8'
		: 'px-4 pt-4 sm:px-6'}
	data-testid={variant === 'banner' ? 'deploy-protection-banner' : 'deploy-protection-view'}
>
	<Card class="flex flex-col gap-5 !p-5 sm:!p-6">
		<div class="flex items-start justify-between gap-4">
			<div class="flex items-start gap-3">
				<div class="mt-0.5 rounded-lg bg-primary/10 p-2.5 text-primary">
					<ShieldCheck class="h-5 w-5" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="flex flex-wrap items-center gap-2">
						{#if variant === 'banner'}
							<Badge variant="success">{t('deployProtection.branchCreatedBadge')}</Badge>
						{/if}
						<Badge variant="ghost">
							<GitBranch class="h-3 w-3" aria-hidden="true" />
							<span>{t('deployProtection.targetBranchLabel')}: {branch}</span>
						</Badge>
					</div>
					<h2
						class="mt-2 font-display text-lg font-semibold tracking-tight text-foreground sm:text-xl"
					>
						{variant === 'banner'
							? t('deployProtection.branchCreatedTitle', { branch })
							: t('deployProtection.pageTitle')}
					</h2>
					<p class="mt-1 text-sm leading-relaxed text-muted-foreground">
						{variant === 'banner'
							? t('deployProtection.branchCreatedBody')
							: t('deployProtection.pageSubtitle')}
					</p>
				</div>
			</div>

			{#if variant === 'banner' && ondismiss}
				<IconButton
					label={t('common.close')}
					onclick={ondismiss}
					data-testid="deploy-protection-dismiss-icon"
				>
					<X class="h-4 w-4" aria-hidden="true" />
				</IconButton>
			{/if}
		</div>

		<!-- Provider selector -->
		<div class="flex flex-wrap gap-2" role="tablist" aria-label={t('deployProtection.pageTitle')}>
			<Button
				variant={provider === 'vercel' ? 'primary' : 'secondary'}
				size="sm"
				role="tab"
				aria-selected={provider === 'vercel'}
				onclick={() => selectProvider('vercel')}
				data-testid="deploy-provider-vercel"
			>
				<Triangle class="h-3.5 w-3.5" aria-hidden="true" />
				<span>{t('deployProtection.providerVercel')}</span>
			</Button>
			<Button
				variant={provider === 'cloudflare' ? 'primary' : 'secondary'}
				size="sm"
				role="tab"
				aria-selected={provider === 'cloudflare'}
				onclick={() => selectProvider('cloudflare')}
				data-testid="deploy-provider-cloudflare"
			>
				<Cloud class="h-3.5 w-3.5" aria-hidden="true" />
				<span>{t('deployProtection.providerCloudflare')}</span>
			</Button>
		</div>

		<!-- Provider-specific instructions + auto-generate -->
		<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
			<div class="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4">
				<h3 class="text-xs font-bold tracking-widest text-muted-foreground uppercase">
					{t('deployProtection.manualStepsHeading')}
				</h3>

				{#if provider === 'vercel'}
					<ol class="flex flex-col gap-3 text-sm leading-relaxed text-foreground">
						<li>
							<p>{t('deployProtection.vercelStep1')}</p>
							<div class="relative mt-2">
								<pre
									class="overflow-x-auto rounded-lg border border-border bg-background p-3 pr-16 font-mono text-xs text-foreground">{vercelJsonPreview}</pre>
								<Button
									variant="ghost"
									size="sm"
									class="absolute top-2 right-2 !h-7 !px-2 text-xs"
									onclick={() => copyText('vercel-json', vercelJsonPreview)}
								>
									{#if copiedKey === 'vercel-json'}
										<Check class="h-3.5 w-3.5 text-success" aria-hidden="true" />
										<span>{t('deployProtection.copied')}</span>
									{:else}
										<Copy class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('deployProtection.copy')}</span>
									{/if}
								</Button>
							</div>
						</li>
						<li>
							<p>{t('deployProtection.vercelStep2')}</p>
							<div class="relative mt-2">
								<pre
									class="overflow-x-auto rounded-lg border border-border bg-background p-3 pr-16 font-mono text-xs text-foreground">{vercelCommand}</pre>
								<Button
									variant="ghost"
									size="sm"
									class="absolute top-2 right-2 !h-7 !px-2 text-xs"
									onclick={() => copyText('vercel-cmd', vercelCommand)}
								>
									{#if copiedKey === 'vercel-cmd'}
										<Check class="h-3.5 w-3.5 text-success" aria-hidden="true" />
										<span>{t('deployProtection.copied')}</span>
									{:else}
										<Copy class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('deployProtection.copy')}</span>
									{/if}
								</Button>
							</div>
						</li>
					</ol>
				{:else}
					<ol class="flex flex-col gap-3 text-sm leading-relaxed text-foreground">
						<li>{t('deployProtection.cloudflareStep1')}</li>
						<li>{t('deployProtection.cloudflareStep2')}</li>
						<li>
							<p>{t('deployProtection.cloudflareStep3')}</p>
							<div class="relative mt-2">
								<pre
									class="overflow-x-auto rounded-lg border border-border bg-background p-3 pr-16 font-mono text-xs text-foreground">{cloudflareCommand}</pre>
								<Button
									variant="ghost"
									size="sm"
									class="absolute top-2 right-2 !h-7 !px-2 text-xs"
									onclick={() => copyText('cf-cmd', cloudflareCommand)}
								>
									{#if copiedKey === 'cf-cmd'}
										<Check class="h-3.5 w-3.5 text-success" aria-hidden="true" />
										<span>{t('deployProtection.copied')}</span>
									{:else}
										<Copy class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('deployProtection.copy')}</span>
									{/if}
								</Button>
							</div>
						</li>
					</ol>
				{/if}
			</div>

			<div
				class="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4"
			>
				<div class="flex flex-col gap-3">
					<h3 class="text-xs font-bold tracking-widest text-muted-foreground uppercase">
						{t('deployProtection.autoGenerateHeading')}
					</h3>
					<p class="text-sm leading-relaxed text-muted-foreground">
						{provider === 'vercel'
							? t('deployProtection.vercelAutoHint')
							: t('deployProtection.cloudflareAutoHint')}
					</p>

					{#if provider === 'cloudflare'}
						<div class="relative">
							<pre
								class="overflow-x-auto rounded-lg border border-border bg-background p-3 pr-16 font-mono text-xs text-foreground">{cloudflareScriptPreview}</pre>
							<Button
								variant="ghost"
								size="sm"
								class="absolute top-2 right-2 !h-7 !px-2 text-xs"
								onclick={() => copyText('cf-script', cloudflareScriptPreview)}
							>
								{#if copiedKey === 'cf-script'}
									<Check class="h-3.5 w-3.5 text-success" aria-hidden="true" />
									<span>{t('deployProtection.copied')}</span>
								{:else}
									<Copy class="h-3.5 w-3.5" aria-hidden="true" />
									<span>{t('deployProtection.copy')}</span>
								{/if}
							</Button>
						</div>
					{/if}

					{#if !canWrite}
						<Alert variant="warning">{t('deployProtection.readOnlyHint')}</Alert>
					{/if}

					{#if status}
						<Alert variant={status.kind === 'success' ? 'success' : 'error'}>
							{status.message}
						</Alert>
					{/if}
				</div>

				<div class="flex flex-col gap-2">
					<Button
						variant="primary"
						disabled={!canWrite || busy}
						loading={busy}
						onclick={generateConfig}
						data-testid="deploy-protection-generate"
					>
						<Sparkles class="h-4 w-4" aria-hidden="true" />
						<span>
							{#if busy}
								{provider === 'vercel'
									? t('deployProtection.vercelGenerating')
									: t('deployProtection.cloudflareGenerating')}
							{:else}
								{provider === 'vercel'
									? t('deployProtection.vercelGenerateButton')
									: t('deployProtection.cloudflareGenerateButton')}
							{/if}
						</span>
					</Button>

					{#if variant === 'banner'}
						<div class="mt-1 flex flex-wrap items-center justify-between gap-2 pt-1">
							<button
								type="button"
								class="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
								onclick={openFullView}
								data-testid="deploy-protection-open-full"
							>
								<span>{t('deployProtection.openFullSection')}</span>
								<ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
							</button>
							{#if ondismiss}
								<Button
									variant="ghost"
									size="sm"
									onclick={ondismiss}
									data-testid="deploy-protection-dismiss"
								>
									{t('deployProtection.dismissButton')}
								</Button>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		</div>

		{#if variant === 'banner'}
			<p class="text-xs text-muted-foreground">{t('deployProtection.revisitHint')}</p>
		{/if}
	</Card>
</section>
