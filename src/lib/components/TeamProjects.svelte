<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Users from '@lucide/svelte/icons/users';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Plus from '@lucide/svelte/icons/plus';
	import Search from '@lucide/svelte/icons/search';
	import Lock from '@lucide/svelte/icons/lock';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Mail from '@lucide/svelte/icons/mail';
	import X from '@lucide/svelte/icons/x';
	import { Alert, Badge, Button, Card, Input, Modal } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { i18n } from '$lib/ui/i18n/store.svelte';
	import {
		formatAccessCodeInput,
		teamProjects,
		teamRequest,
		type TeamMember,
		type TeamRole
	} from '$lib/adapters/team';
	import { brandRepoUrl, brandBranch } from '$lib/adapters/remote';
	import { getStores } from '$lib/state';

	const stores = getStores();
	let projects = $state<TeamMember[]>([]);
	let proxyAvailable = $state(false);
	let setupKeyRequired = $state(false);
	let emailLoginAvailable = $state(false);
	let emailLink = $state('');
	let loginOpen = $state(false);
	let loginRepository = $state('');
	let loginEmail = $state('');
	let loginSent = $state(false);
	let invitation = $state('');
	let redeemOpen = $state(false);
	let codeInput = $state('');
	let searchQuery = $state('');
	let connectModalOpen = $state(false);
	let repoInput = $state('');
	let branchInput = $state('quill-md');
	let emailInput = $state('');
	let tokenInput = $state('');
	let setupKeyInput = $state('');
	let busy = $state(false);
	let openingId = $state<string | null>(null);
	let error = $state('');
	let connectError = $state('');
	let connectConflict = $state(false);

	function parseRepoLabel(url: string): { owner: string; name: string; host: string } {
		try {
			const parsed = new URL(url);
			const parts = parsed.pathname.split('/').filter(Boolean);
			return {
				owner: parts[0] ?? parsed.hostname,
				name: (parts[1] ?? url).replace(/\.git$/i, ''),
				host: parsed.hostname.includes('gitlab') ? 'GitLab' : 'GitHub'
			};
		} catch {
			return { owner: '', name: url, host: 'Git' };
		}
	}

	function roleBadgeVariant(role: TeamRole): 'primary' | 'success' | 'ghost' {
		if (role === 'admin') return 'primary';
		if (role === 'editor') return 'success';
		return 'ghost';
	}

	const filteredProjects = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return projects;
		return projects.filter(
			(m) =>
				m.repository.toLowerCase().includes(q) ||
				(m.branch ?? 'quill-md').toLowerCase().includes(q) ||
				m.role.toLowerCase().includes(q) ||
				m.email.toLowerCase().includes(q)
		);
	});

	onMount(() => {
		function readAccessLink() {
			const params = new URLSearchParams(location.hash.slice(1));
			const inviteKey = params.get('team-invite');
			const emailKey = params.get('team-email');
			if (inviteKey || emailKey) {
				invitation = inviteKey ?? '';
				emailLink = emailKey ?? '';
				error = '';
				history.replaceState(history.state, '', location.pathname + location.search);
			}
		}
		readAccessLink();
		window.addEventListener('hashchange', readAccessLink);
		void teamProjects()
			.then((res) => {
				proxyAvailable = true;
				projects = res.projects;
				setupKeyRequired = res.setupKeyRequired;
				emailLoginAvailable = res.emailLoginAvailable;
			})
			.catch(() => {
				if (invitation || emailLink) error = t('team.failed');
			});
		return () => window.removeEventListener('hashchange', readAccessLink);
	});

	async function open(member: TeamMember) {
		await stores.mode.openRemote(
			{
				url: brandRepoUrl(member.repository),
				branch: brandBranch(member.branch ?? 'quill-md'),
				teamProject: member.project
			},
			''
		);
		if (!stores.config.config && member.role !== 'admin') throw new Error(t('team.setup'));
		await goto(!stores.config.config ? resolve('/wizard') : resolve('/remote'));
	}

	async function openProject(project: string) {
		const res = await teamProjects();
		projects = res.projects;
		const member = projects.find((item) => item.project === project);
		if (!member) throw new Error(t('team.denied'));
		await open(member);
	}

	async function enter(member?: TeamMember, rawKey?: string) {
		if (busy) return;
		const key = formatAccessCodeInput(rawKey ?? invitation);
		if (!member && !key) return;
		busy = true;
		openingId = member?.project ?? null;
		error = '';
		try {
			if (member) await open(member);
			else {
				const { project } = await teamRequest<{ project: string }>('redeem', { key });
				invitation = '';
				codeInput = '';
				redeemOpen = false;
				await openProject(project);
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
			openingId = null;
		}
	}

	function toggleRedeem() {
		redeemOpen = !redeemOpen;
		loginOpen = false;
		error = '';
	}

	function toggleLogin() {
		loginOpen = !loginOpen;
		redeemOpen = false;
		loginSent = false;
		error = '';
	}

	function loginFromConflict() {
		loginRepository = repoInput;
		loginEmail = emailInput;
		tokenInput = '';
		setupKeyInput = '';
		closeConnectModal();
		loginOpen = false;
		toggleLogin();
	}

	async function requestLogin(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		error = '';
		loginSent = false;
		try {
			await teamRequest('login-link', {
				repository: loginRepository,
				email: loginEmail,
				language: i18n.locale
			});
			loginSent = true;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
		}
	}

	async function confirmEmailLink() {
		if (busy || !emailLink) return;
		busy = true;
		error = '';
		try {
			const { project } = await teamRequest<{ project: string }>('email-link', { key: emailLink });
			emailLink = '';
			invitation = '';
			await openProject(project);
		} catch (cause) {
			const status = (cause as { status?: number })?.status;
			error =
				status === 403
					? t('team.emailLinkInvalid')
					: cause instanceof Error
						? cause.message
						: t('team.failed');
		} finally {
			busy = false;
		}
	}

	function openConnectModal() {
		connectError = '';
		connectConflict = false;
		connectModalOpen = true;
	}

	function closeConnectModal() {
		if (busy) return;
		connectModalOpen = false;
		connectError = '';
		connectConflict = false;
	}

	async function connect(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		connectError = '';
		connectConflict = false;
		try {
			const repository = repoInput
				.trim()
				.replace(/\/+$/, '')
				.replace(/\.git$/i, '');
			const { project } = await teamRequest<{ project: string }>('connect', {
				repository,
				branch: branchInput.trim() || 'quill-md',
				email: emailInput.trim(),
				token: tokenInput.trim(),
				...(setupKeyRequired ? { setupSecret: setupKeyInput.trim() } : {})
			});
			tokenInput = '';
			setupKeyInput = '';
			const res = await teamProjects();
			projects = res.projects;
			const created = projects.find((item) => item.project === project);
			if (!created) throw new Error(t('team.denied'));
			connectModalOpen = false;
			await open(created);
		} catch (cause) {
			const status = (cause as { status?: number })?.status;
			connectConflict = status === 409;
			connectError = connectConflict
				? t('team.connectConflict')
				: cause instanceof Error
					? cause.message
					: t('team.failed');
		} finally {
			busy = false;
		}
	}
</script>

{#if invitation || emailLink || projects.length || proxyAvailable || error}
	<Card class="gap-5 !p-5 shadow-none sm:!p-6">
		<!-- Header -->
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="flex items-start gap-3">
				<div class="rounded-lg bg-primary/10 p-2.5 text-primary">
					<Users class="h-5 w-5" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<div class="flex items-center gap-2">
						<h2 class="text-lg font-semibold tracking-tight text-foreground">
							{t('team.projects')}
						</h2>
						{#if projects.length > 0}
							<Badge variant="ghost" size="sm">{projects.length}</Badge>
						{/if}
					</div>
					<p class="mt-0.5 text-sm leading-relaxed text-muted-foreground">
						{t('team.projectsSubtitle')}
					</p>
				</div>
			</div>

			{#if proxyAvailable}
				<div class="flex flex-wrap items-center gap-2">
					{#if emailLoginAvailable}
						<Button
							variant="outline"
							size="sm"
							class="min-h-10 gap-1.5 !rounded-md"
							onclick={toggleLogin}
							aria-expanded={loginOpen}
							aria-controls="team-login-form"
						>
							<Mail class="h-4 w-4" aria-hidden="true" />
							{t('team.loginAgain')}
						</Button>
					{/if}
					<Button
						variant="outline"
						size="sm"
						class="min-h-10 shrink-0 cursor-pointer gap-1.5 !rounded-md"
						onclick={toggleRedeem}
						data-testid="team-redeem-toggle"
					>
						<KeyRound class="h-4 w-4" aria-hidden="true" />
						<span>{t('team.redeemButton')}</span>
					</Button>
					<Button
						variant="outline"
						size="sm"
						class="min-h-10 shrink-0 cursor-pointer gap-1.5 !rounded-md"
						onclick={openConnectModal}
						data-testid="team-connect-open"
					>
						<Plus class="h-4 w-4" aria-hidden="true" />
						<span>{t('team.connectButton')}</span>
					</Button>
				</div>
			{/if}
		</div>

		<!-- Pending invitation callout -->
		{#if emailLink}
			<div
				class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/40 bg-primary/5 p-4"
			>
				<div>
					<p class="text-sm font-semibold text-foreground">{t('team.emailLinkTitle')}</p>
					<p class="mt-0.5 text-xs text-muted-foreground">{t('team.emailLinkHint')}</p>
				</div>
				<Button size="sm" loading={busy} onclick={confirmEmailLink}
					>{t('team.emailLinkConfirm')}</Button
				>
			</div>
		{:else if invitation}
			<div
				class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/40 bg-primary/5 p-4"
			>
				<div class="flex items-start gap-3">
					<div class="rounded-lg bg-primary/15 p-2 text-primary">
						<UserPlus class="h-5 w-5" aria-hidden="true" />
					</div>
					<div class="min-w-0">
						<p class="text-sm font-semibold text-foreground">{t('team.inviteBannerTitle')}</p>
						<p class="mt-0.5 text-xs text-muted-foreground">{t('team.inviteBannerBody')}</p>
					</div>
				</div>
				<Button
					variant="primary"
					size="sm"
					loading={busy}
					class="min-h-10 cursor-pointer !rounded-md"
					onclick={() => enter()}
				>
					{t('team.accept')}
				</Button>
			</div>
		{/if}

		{#if loginOpen}
			<form
				id="team-login-form"
				class="grid gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 sm:grid-cols-2"
				onsubmit={requestLogin}
			>
				<p class="text-sm text-muted-foreground sm:col-span-2">{t('team.loginEmailHint')}</p>
				<div class="flex flex-col gap-1.5">
					<label for="team-login-repository" class="text-xs font-medium"
						>{t('team.connectRepo')}</label
					>
					<Input
						id="team-login-repository"
						type="url"
						bind:value={loginRepository}
						required
						disabled={busy}
					/>
				</div>
				<div class="flex flex-col gap-1.5">
					<label for="team-login-email" class="text-xs font-medium">{t('team.connectEmail')}</label>
					<Input
						id="team-login-email"
						type="email"
						autocomplete="email"
						bind:value={loginEmail}
						required
						disabled={busy}
					/>
				</div>
				<div class="flex flex-wrap items-center gap-3 sm:col-span-2">
					<Button type="submit" size="sm" loading={busy}>{t('team.sendLoginLink')}</Button>
					{#if loginSent}<p role="status" class="text-sm">{t('team.loginEmailSent')}</p>{/if}
				</div>
			</form>
		{/if}

		<!-- Manual access code entry -->
		{#if redeemOpen && !invitation && !emailLink}
			<form
				class="flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4"
				onsubmit={(e) => {
					e.preventDefault();
					void enter(undefined, codeInput);
				}}
				data-testid="team-redeem-form"
			>
				<div class="flex items-start justify-between gap-3">
					<div class="flex items-start gap-3">
						<div class="rounded-lg bg-primary/15 p-2 text-primary">
							<KeyRound class="h-4 w-4" aria-hidden="true" />
						</div>
						<div class="min-w-0">
							<p class="text-sm font-semibold text-foreground">{t('team.redeemTitle')}</p>
							<p class="mt-0.5 text-xs text-muted-foreground">{t('team.redeemBody')}</p>
						</div>
					</div>
					<button
						type="button"
						aria-label={t('common.close')}
						onclick={() => (redeemOpen = false)}
						class="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
					>
						<X class="h-4 w-4" aria-hidden="true" />
					</button>
				</div>
				<div class="flex flex-col gap-2 sm:flex-row sm:items-end">
					<div class="flex flex-1 flex-col gap-1">
						<label for="team-redeem-code" class="text-xs font-medium text-foreground">
							{t('team.redeemInputLabel')}
						</label>
						<Input
							id="team-redeem-code"
							type="text"
							autocomplete="off"
							spellcheck={false}
							bind:value={codeInput}
							oninput={(e) => {
								const formatted = formatAccessCodeInput(e.currentTarget.value);
								codeInput = formatted;
								if (e.currentTarget.value !== formatted) e.currentTarget.value = formatted;
							}}
							placeholder={t('team.redeemPlaceholder')}
							required
							disabled={busy}
							class="!h-10 !rounded-md font-mono tracking-wider"
						/>
					</div>
					<Button
						type="submit"
						variant="primary"
						size="sm"
						loading={busy}
						class="h-10 shrink-0 cursor-pointer !rounded-md"
						data-testid="team-redeem-submit"
					>
						{t('team.accept')}
					</Button>
				</div>
			</form>
		{/if}

		<!-- Multi-repo filter when 4+ repos connected -->
		{#if projects.length > 3}
			<div class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder={t('team.projectsSearch')}
					aria-label={t('team.projectsSearch')}
					class="min-h-10 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none"
				/>
			</div>
		{/if}

		<!-- Connected repositories grid -->
		{#if projects.length > 0}
			{#if filteredProjects.length > 0}
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					{#each filteredProjects as member (member.project)}
						{@const info = parseRepoLabel(member.repository)}
						<button
							type="button"
							disabled={busy}
							onclick={() => enter(member)}
							class="group flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border border-border bg-background p-4 text-left transition-colors duration-200 hover:border-primary/50 hover:bg-muted/25 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
						>
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-1.5 text-xs text-muted-foreground">
										<span class="font-medium">{info.host}</span>
										<span aria-hidden="true">/</span>
										<span class="truncate">{info.owner}</span>
									</div>
									<p class="mt-0.5 truncate text-sm font-semibold text-foreground">
										{info.name}
									</p>
								</div>
								<span class="shrink-0">
									<Badge variant={roleBadgeVariant(member.role)} size="sm">
										{t('team.' + member.role)}
									</Badge>
								</span>
							</div>

							<div
								class="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground"
							>
								<div class="flex min-w-0 items-center gap-2">
									<span class="inline-flex shrink-0 items-center gap-1 font-mono">
										<GitBranch class="h-3.5 w-3.5" aria-hidden="true" />
										{member.branch ?? 'quill-md'}
									</span>
									<span class="opacity-40" aria-hidden="true">·</span>
									<span class="truncate">{member.email}</span>
								</div>
								<ArrowRight
									class="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover:text-primary"
									aria-hidden="true"
								/>
							</div>
							{#if openingId === member.project}
								<span class="sr-only">{t('common.loading')}</span>
							{/if}
						</button>
					{/each}
				</div>
			{:else}
				<p
					class="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground"
				>
					{t('team.projectsNoMatch')}
				</p>
			{/if}
		{:else if proxyAvailable && !invitation && !emailLink && !redeemOpen && !loginOpen}
			<p
				class="rounded-lg border border-dashed border-border bg-background/60 p-4 text-sm text-muted-foreground"
			>
				{t('team.projectsEmpty')}
			</p>
		{/if}

		{#if error}<Alert variant="error">{error}</Alert>{/if}
	</Card>
{/if}

<Modal open={connectModalOpen} onclose={closeConnectModal} class="max-w-xl">
	<div class="flex flex-col gap-5" data-testid="team-connect-modal">
		<div class="flex items-start justify-between gap-4 border-b border-border pb-4">
			<div class="flex items-start gap-3">
				<div class="rounded-lg bg-primary/10 p-2 text-primary">
					<GitBranch class="h-5 w-5" aria-hidden="true" />
				</div>
				<div>
					<h2 class="text-lg font-semibold text-foreground">{t('team.connectTitle')}</h2>
					<p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
						{t('team.connectHint')}
					</p>
				</div>
			</div>
			<button
				type="button"
				aria-label={t('common.close')}
				onclick={closeConnectModal}
				class="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</button>
		</div>

		<form class="grid gap-4 sm:grid-cols-2" onsubmit={connect}>
			<div class="flex flex-col gap-1.5 sm:col-span-2">
				<label for="team-connect-repo" class="text-xs font-medium text-foreground">
					{t('team.connectRepo')}
				</label>
				<Input
					id="team-connect-repo"
					type="url"
					bind:value={repoInput}
					placeholder={t('team.connectRepoPlaceholder')}
					required
					disabled={busy}
					class="!h-10 !rounded-md"
				/>
			</div>

			<div class="flex flex-col gap-1.5">
				<label for="team-connect-email" class="text-xs font-medium text-foreground">
					{t('team.connectEmail')}
				</label>
				<Input
					id="team-connect-email"
					type="email"
					bind:value={emailInput}
					placeholder={t('team.connectEmailPlaceholder')}
					required
					disabled={busy}
					class="!h-10 !rounded-md"
				/>
			</div>

			<div class="flex flex-col gap-1.5">
				<label for="team-connect-branch" class="text-xs font-medium text-foreground">
					{t('team.connectBranch')}
				</label>
				<Input
					id="team-connect-branch"
					type="text"
					bind:value={branchInput}
					required
					disabled={busy}
					class="!h-10 !rounded-md font-mono"
				/>
			</div>

			<div class="flex flex-col gap-1.5 sm:col-span-2">
				<label for="team-connect-token" class="text-xs font-medium text-foreground">
					{t('team.connectToken')}
				</label>
				<Input
					id="team-connect-token"
					type="password"
					autocomplete="off"
					bind:value={tokenInput}
					required
					disabled={busy}
					class="!h-10 !rounded-md"
				/>
			</div>

			{#if setupKeyRequired}
				<div class="flex flex-col gap-1.5 sm:col-span-2">
					<label
						for="team-connect-setup-key"
						class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground"
					>
						<Lock class="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
						{t('team.connectSetupKey')}
					</label>
					<Input
						id="team-connect-setup-key"
						type="password"
						autocomplete="off"
						bind:value={setupKeyInput}
						required
						disabled={busy}
						class="!h-10 !rounded-md"
					/>
				</div>
			{/if}

			{#if connectError}
				<div class="sm:col-span-2">
					<Alert variant="error">
						{#if connectConflict && emailLoginAvailable}
							<p>{t('team.alreadyConnected')}</p>
							<Button class="mt-2" variant="outline" size="sm" onclick={loginFromConflict}>
								{t('team.loginAgain')}
							</Button>
						{:else}
							{connectError}
						{/if}
					</Alert>
				</div>
			{/if}

			<div class="flex items-center justify-end gap-2 border-t border-border pt-4 sm:col-span-2">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={busy}
					class="cursor-pointer !rounded-md"
					onclick={closeConnectModal}
				>
					{t('common.cancel')}
				</Button>
				<Button
					type="submit"
					variant="primary"
					size="sm"
					loading={busy}
					class="cursor-pointer !rounded-md"
					data-testid="team-connect-submit"
				>
					{t('team.connectSubmit')}
				</Button>
			</div>
		</form>
	</div>
</Modal>
