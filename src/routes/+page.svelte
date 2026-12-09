<!--
	Home screen (sub-phase 6D — ERS §4.1.2).

	Three regions, top to bottom:
	  1. Hero — app name + tagline + two equal-weight action cards
	     (open local / browse remote).
	  2. Recent folders list — only when `mode.recentHandles` is non-empty.
	  3. "How it works" onboarding strip — only when there are no recent
	     folders (first-time user copy).

	The chrome (TopBar + theme toggle) lives in `AppShell.svelte`. The
	page itself is a centred column; the layout widens on `md:`.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import FolderOpen from '@lucide/svelte/icons/folder-open';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Lock from '@lucide/svelte/icons/lock';
	import { Alert, Button, Card, Input } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { isFsaAvailable, isFsaPermissionError } from '$lib/adapters/feature-detect';
	import { RemoteBranchMissingError } from '$lib/adapters/errors';
	import { LocalFsAdapter, type HandleRecord } from '$lib/adapters';
	import { detectProvider } from '$lib/adapters/providers/detect';
	import { getStores } from '$lib/state';
	import TeamProjects from '$lib/components/TeamProjects.svelte';
	import HowItWorksStrip from '$lib/components/HowItWorksStrip.svelte';
	import RecentFoldersList from '$lib/components/RecentFoldersList.svelte';

	const stores = getStores();
	type RepoAvailability = 'public' | 'token-required' | 'unsupported' | 'invalid';

	let pat = $state('');
	let repoUrl = $state('');
	let repoBranch = $state('quill-md');
	let openError = $state<string | null>(null);
	let remoteError = $state<string | null>(null);
	let localLoading = $state(false);
	let remoteLoading = $state(false);
	let access = $state<{ url: string; availability: RepoAvailability } | null>(null);
	let wantsToEdit = $state(false);
	let isCheckingAccess = $state(false);

	const fsaSupported = $derived(isFsaAvailable());
	const recentCount = $derived(stores.mode.recentHandles.length);
	const lastFolder = $derived(stores.mode.lastActiveFolder);
	const availability = $derived(access?.url === repoUrl.trim() ? access.availability : null);
	const accessError = $derived(
		availability === 'unsupported'
			? t('home.remoteUnsupported')
			: availability === 'invalid'
				? t('home.remoteInvalid')
				: null
	);
	const requiresToken = $derived(
		availability === 'token-required' || (availability === 'public' && wantsToEdit)
	);

	$effect(() => {
		const url = repoUrl.trim();
		if (!url) {
			access = null;
			isCheckingAccess = false;
			return;
		}

		isCheckingAccess = false;
		try {
			const parsedUrl = new URL(url);
			const provider = detectProvider(parsedUrl);
			if (!provider) {
				access = { url, availability: 'unsupported' };
				return;
			}
			const parsed = provider.parseUrl(parsedUrl);
			if (!provider.isPublic) {
				access = { url, availability: 'token-required' };
				return;
			}
			let stale = false;
			isCheckingAccess = true;
			const timer = setTimeout(async () => {
				const isPublic = await provider.isPublic?.(parsed).catch(() => false);
				if (stale) return;
				access = { url, availability: isPublic ? 'public' : 'token-required' };
				isCheckingAccess = false;
			}, 500);
			return () => {
				stale = true;
				clearTimeout(timer);
			};
		} catch {
			access = { url, availability: 'invalid' };
		}
	});

	async function openLocalFolder(): Promise<void> {
		if (localLoading) return;
		openError = null;
		if (!fsaSupported) {
			openError = t('home.fsaUnavailable');
			return;
		}
		localLoading = true;
		try {
			const adapter = await LocalFsAdapter.pick();
			await stores.mode.openLocalFolder(adapter.directoryHandle);
			await Promise.all([stores.config.load(), stores.templates.load()]);
			await stores.issues.load();

			if (stores.config.config === null) {
				await goto(resolve('/wizard'));
			} else {
				await goto(resolve('/local'));
			}
		} catch (cause) {
			if (!(
				isFsaPermissionError(cause) &&
				cause.cause instanceof DOMException &&
				cause.cause.name === 'AbortError'
			)) {
				openError = (cause as Error).message;
			}
		} finally {
			localLoading = false;
		}
	}

	async function openRemoteRepo(): Promise<void> {
		if (remoteLoading || isCheckingAccess || accessError || (requiresToken && !pat.trim())) return;
		remoteError = null;
		remoteLoading = true;
		try {
			const url = repoUrl.trim() as unknown as Parameters<typeof stores.mode.openRemote>[0]['url'];
			const branch = repoBranch.trim() as unknown as Parameters<
				typeof stores.mode.openRemote
			>[0]['branch'];
			await stores.mode.openRemote(
				{ url, branch, editBranch: branch, readOnly: !wantsToEdit },
				pat.trim()
			);
			await Promise.all([stores.config.load(), stores.templates.load()]);
			await stores.issues.load();
			if (stores.config.config === null) {
				if (stores.mode.isReadOnly) {
					await stores.mode.signOut();
					throw new Error(t('home.remoteUninitialized'));
				}
				await goto(resolve('/wizard'));
			} else {
				await goto(resolve('/remote'));
			}
		} catch (cause) {
			remoteError =
				cause instanceof RemoteBranchMissingError
					? t('common.remoteBranchMissing', { branch: cause.branch })
					: (cause as Error).message;
		} finally {
			remoteLoading = false;
		}
	}

	async function restoreFolder(record: HandleRecord): Promise<void> {
		if (localLoading) return;
		openError = null;
		localLoading = true;
		try {
			await stores.mode.openLocalFolder(record.handle);
			await Promise.all([stores.config.load(), stores.templates.load()]);
			await stores.issues.load();
			if (stores.config.config === null) {
				await goto(resolve('/wizard'));
			} else {
				await goto(resolve('/local'));
			}
		} catch (cause) {
			openError = (cause as Error).message;
		} finally {
			localLoading = false;
		}
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
			e.preventDefault();
			if (fsaSupported) openLocalFolder();
		}
	}}
/>

<div class="mx-auto flex w-full max-w-5xl flex-col gap-7 px-4 py-8 sm:gap-9 sm:px-8 sm:py-12">
	<section aria-labelledby="home-hero-title" class="mx-auto max-w-4xl text-center">
		<h1
			id="home-hero-title"
			class="font-display text-3xl leading-tight font-bold tracking-tight text-balance sm:text-5xl"
		>
			{t('home.chooseModeTitle')}
		</h1>
		<p class="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
			{t('home.heroSubtitle')}
		</p>
	</section>

	{#if lastFolder}
		{@const record = stores.mode.recentHandles.find((item) => item.name === lastFolder)}
		{#if record}
			<div
				class="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3"
			>
				<FolderOpen class="h-5 w-5 text-primary" aria-hidden="true" />
				<p class="min-w-0 flex-1 text-sm font-semibold break-words">
					{t('home.restoreSessionTitle', { folder: lastFolder })}
				</p>
				<Button
					variant="secondary"
					size="sm"
					loading={localLoading}
					onclick={() => restoreFolder(record)}
				>
					{t('home.restoreSessionAction')}
				</Button>
			</div>
		{/if}
	{/if}

	<TeamProjects />

	<section
		aria-label={t('home.chooseModeAria')}
		class="grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:items-stretch"
	>
		<Card class="gap-4 !p-5 shadow-none focus-within:border-primary/50 sm:!p-6">
			<div class="flex items-start gap-3">
				<div class="rounded-lg bg-muted/45 p-2.5 text-foreground">
					<FolderOpen class="h-5 w-5" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<h2 class="text-lg font-semibold tracking-tight">{t('home.openLocalTitle')}</h2>
					<p class="mt-1 text-sm leading-relaxed text-muted-foreground">
						{t('home.openLocalBody')}
					</p>
				</div>
			</div>
			<div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
				<code class="rounded-md border border-border bg-background px-2.5 py-1 font-mono"
					>.quill.md/</code
				>
				<span class="inline-flex items-center gap-1.5">
					<Lock class="h-3.5 w-3.5 text-primary" aria-hidden="true" />
					{t('home.localPrivacy')}
				</span>
			</div>
			{#if !fsaSupported}
				<Alert variant="warning">{t('home.fsaUnavailable')}</Alert>
			{/if}
			{#if openError}
				<Alert variant="error">{openError}</Alert>
			{/if}
			<div class="mt-auto">
				<Button
					variant="primary"
					onclick={openLocalFolder}
					disabled={!fsaSupported}
					loading={localLoading}
					class="min-h-11 !rounded-md"
				>
					{t('home.openLocalButton')}
				</Button>
			</div>
		</Card>

		<Card class="!p-5 shadow-none focus-within:border-primary/50 sm:!p-6">
			<form
				class="flex h-full flex-col gap-4"
				onsubmit={(event) => {
					event.preventDefault();
					void openRemoteRepo();
				}}
			>
				<div class="flex items-start gap-3">
					<div class="rounded-lg bg-secondary/20 p-2.5 text-foreground">
						<GitBranch class="h-5 w-5" aria-hidden="true" />
					</div>
					<div class="min-w-0">
						<h2 class="text-lg font-semibold tracking-tight">{t('home.openRemoteTitle')}</h2>
						<p class="mt-1 text-sm leading-relaxed text-muted-foreground">
							{t('home.openRemoteBody')}
						</p>
					</div>
				</div>
				<div class="flex flex-col gap-1.5">
					<label for="remote-repo-url" class="text-sm font-medium">{t('home.remoteUrlLabel')}</label
					>
					<Input
						id="remote-repo-url"
						bind:value={repoUrl}
						type="url"
						autocomplete="url"
						error={accessError}
						oninput={() => {
							pat = '';
							remoteError = null;
						}}
						placeholder={t('home.remoteUrlPlaceholder')}
						required
						class="!h-11 !rounded-md"
					/>
				</div>

				{#if isCheckingAccess}
					<p role="status" class="text-xs text-muted-foreground">{t('home.checkingRemote')}</p>
				{:else if availability === 'public' || availability === 'token-required'}
					<label class="flex flex-col gap-1.5 text-sm font-medium">
						{t('home.accessModeLabel')}
						<select
							bind:value={wantsToEdit}
							class="min-h-11 rounded-md border border-border bg-background px-3 font-normal focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
						>
							<option value={false}>{t('home.modeReadOnly')}</option>
							<option value={true}>{t('home.modeEdit')}</option>
						</select>
					</label>
				{/if}

				{#if requiresToken}
					{@render tokenField()}
				{/if}
				<details class="group rounded-md border border-border bg-background">
					<summary
						class="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-3 py-2 text-sm font-medium outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden"
					>
						<GitBranch class="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
						<span>{t('home.remoteOptions')}</span>
						<code
							class="ml-auto max-w-36 truncate font-mono text-xs text-muted-foreground"
							title={repoBranch}>{repoBranch}</code
						>
						<ChevronDown
							class="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-[var(--motion-fast)] group-open:rotate-180"
							aria-hidden="true"
						/>
					</summary>
					<div class="space-y-3 border-t border-border px-3 py-3">
						<div class="flex flex-col gap-1.5">
							<label for="remote-repo-branch" class="text-sm font-medium"
								>{t('home.remoteBranchLabel')}</label
							>
							<Input
								id="remote-repo-branch"
								bind:value={repoBranch}
								placeholder={t('home.remoteBranchPlaceholder')}
								required
								class="!h-11 !rounded-md"
							/>
						</div>
						{#if !requiresToken}{@render tokenField()}{/if}
					</div>
				</details>

				{#if remoteError}
					<Alert variant="error">{remoteError}</Alert>
				{/if}
				<div class="mt-auto flex flex-wrap items-center gap-3">
					<Button
						type="submit"
						variant="outline"
						class="min-h-11 !rounded-md"
						disabled={!repoUrl.trim() ||
							!repoBranch.trim() ||
							isCheckingAccess ||
							!!accessError ||
							(requiresToken && !pat.trim())}
						loading={remoteLoading}
					>
						{t('home.openRemoteButton')}
					</Button>
				</div>
			</form>
		</Card>
	</section>

	{#if recentCount > 0}
		<RecentFoldersList />
	{:else}
		<HowItWorksStrip />
	{/if}
</div>

{#snippet tokenField()}
	<div class="flex flex-col gap-1.5">
		<label for="remote-repo-token" class="text-sm font-medium">{t('home.remotePatLabel')}</label>
		<Input
			id="remote-repo-token"
			bind:value={pat}
			type="password"
			placeholder={t('home.remotePatPlaceholder')}
			autocomplete="off"
			disabled={!availability || !!accessError}
			required={requiresToken}
			aria-describedby="remote-token-help"
			class="!h-11 !rounded-md"
		/>
		<p id="remote-token-help" class="text-xs leading-relaxed text-muted-foreground">
			{requiresToken ? t('home.remotePatHelp') : t('home.remoteOptionalPatHelp')}
		</p>
	</div>
{/snippet}
