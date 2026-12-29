<script lang="ts">
	import { onMount } from 'svelte';
	import Shield from '@lucide/svelte/icons/shield';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Copy from '@lucide/svelte/icons/copy';
	import Check from '@lucide/svelte/icons/check';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Laptop from '@lucide/svelte/icons/laptop';
	import { Alert, Badge, Button, Card, Input, Tabs } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import {
		teamRequest,
		type TeamAuditEntry,
		type TeamMember,
		type TeamRole
	} from '$lib/adapters/team';

	let { project, repository = '' }: { project: string; repository?: string } = $props();

	type TabId = 'members' | 'activity' | 'credential';

	let activeTab = $state<TabId>('members');
	let members = $state<Pick<TeamMember, 'email' | 'role' | 'allowMultiDevice'>[]>([]);
	let auditEntries = $state<TeamAuditEntry[]>([]);
	let activityQuery = $state('');
	let email = $state('');
	let role = $state<TeamRole>('editor');
	let allowMultiDevice = $state(false);
	let token = $state('');
	let inviteCode = $state('');
	let invite = $state('');
	let copiedCode = $state(false);
	let copied = $state(false);
	let error = $state('');
	let notice = $state('');
	let busy = $state(false);
	let loadingAudit = $state(false);

	const roles: TeamRole[] = ['reader', 'editor', 'admin'];
	const externalTarget = '_blank';

	const tabs = $derived([
		{ id: 'members', label: t('team.tabMembers') },
		{ id: 'activity', label: t('team.tabActivity') },
		{ id: 'credential', label: t('team.tabCredential') }
	]);

	const filteredAudit = $derived.by(() => {
		const q = activityQuery.trim().toLowerCase();
		if (!q) return auditEntries;
		return auditEntries.filter(
			(e) =>
				(e.actor ?? '').toLowerCase().includes(q) ||
				e.action.toLowerCase().includes(q) ||
				(e.commitSha ?? '').toLowerCase().includes(q)
		);
	});

	function formatActionLabel(raw: string): string {
		const roomMatch = /^(room\.(?:open|update))\s+team\/[^/]+\/[^/]+\/[^/]+\/(.+)$/.exec(raw);
		if (roomMatch) return `${roomMatch[1]} · ${roomMatch[2]}`;
		return raw;
	}

	function actionBadgeVariant(
		action: string,
		result: number
	): 'success' | 'primary' | 'warning' | 'error' | 'ghost' {
		if (result >= 400) return 'error';
		if (action.startsWith('commit')) return 'success';
		if (action.startsWith('room.')) return 'primary';
		if (
			action.startsWith('invite') ||
			action.startsWith('member') ||
			action.startsWith('credential') ||
			action.startsWith('link-device') ||
			action.startsWith('device.')
		)
			return 'warning';
		return 'ghost';
	}

	function formatTime(ts: number): string {
		try {
			return new Intl.DateTimeFormat(undefined, {
				dateStyle: 'short',
				timeStyle: 'short'
			}).format(ts);
		} catch {
			return new Date(ts).toISOString().slice(0, 16).replace('T', ' ');
		}
	}

	function commitUrl(sha: string): string | null {
		if (!repository) return null;
		const clean = repository.replace(/\/+$/, '');
		return clean.includes('gitlab.com') ? `${clean}/-/commit/${sha}` : `${clean}/commit/${sha}`;
	}

	function initialsFor(addr: string): string {
		const local = addr.split('@')[0] ?? addr;
		return local.slice(0, 2).toUpperCase();
	}

	async function loadAudit() {
		loadingAudit = true;
		try {
			auditEntries = await teamRequest<TeamAuditEntry[]>(project + '/audit', { limit: 100 });
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			loadingAudit = false;
		}
	}

	async function manage(action: string, data: Record<string, unknown> = {}) {
		if (busy) return;
		busy = true;
		error = '';
		notice = '';
		if (action !== 'members') {
			inviteCode = '';
			invite = '';
		}
		copiedCode = false;
		copied = false;
		try {
			if (action === 'invite') {
				const result = await teamRequest<{ key: string }>(project + '/invite', data);
				inviteCode = result.key;
				invite = location.origin + '/#team-invite=' + result.key;
				email = '';
				allowMultiDevice = false;
			} else if (action !== 'members') {
				await teamRequest(project + '/' + action, data);
				notice = t('team.saved');
			}
			members = await teamRequest(project + '/members', {});
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
			token = '';
		}
	}

	function handleTabChange(id: string) {
		activeTab = id as TabId;
		error = '';
		notice = '';
		if (activeTab === 'activity') void loadAudit();
		else if (activeTab === 'members' && members.length === 0) void manage('members');
	}

	async function copyText(value: string, kind: 'code' | 'link') {
		if (!value || typeof navigator === 'undefined' || !navigator.clipboard) return;
		try {
			await navigator.clipboard.writeText(value);
			if (kind === 'code') {
				copiedCode = true;
				setTimeout(() => {
					copiedCode = false;
				}, 2000);
			} else {
				copied = true;
				setTimeout(() => {
					copied = false;
				}, 2000);
			}
		} catch {
			// Clipboard API blocked — readonly input remains selectable
		}
	}

	onMount(() => {
		void manage('members');
	});
</script>

<section
	class="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8"
	data-testid="team-roles-view"
>
	<!-- Header -->
	<header class="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
		<div class="flex min-w-0 items-start gap-3">
			<div class="shrink-0 rounded-lg bg-primary/10 p-2.5 text-primary">
				<Shield class="h-5 w-5" aria-hidden="true" />
			</div>
			<div class="min-w-0">
				<div class="flex flex-wrap items-center gap-2">
					<h1 class="font-display text-2xl font-bold tracking-tight text-foreground">
						{t('team.members')}
					</h1>
					{#if members.length > 0}
						<Badge variant="ghost" size="sm" class="tabular-nums">{members.length}</Badge>
					{/if}
				</div>
				<p class="mt-1 text-sm text-muted-foreground">{t('team.manageSubtitle')}</p>
			</div>
		</div>
	</header>

	<Tabs {tabs} value={activeTab} onchange={handleTabChange} />

	{#if error}<Alert variant="error">{error}</Alert>{/if}
	{#if notice}<Alert variant="success">{notice}</Alert>{/if}

	<!-- Tab 1: Members & Invitations -->
	{#if activeTab === 'members'}
		<div class="flex min-w-0 flex-col gap-6">
			<Card class="min-w-0 gap-4 !p-4 shadow-none sm:!p-5">
				<div class="flex items-start gap-2.5">
					<UserPlus class="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
					<div class="min-w-0">
						<h2 class="text-sm font-semibold text-foreground">{t('team.inviteHeading')}</h2>
						<p class="text-xs text-muted-foreground">{t('team.inviteSubtitle')}</p>
					</div>
				</div>
				<form
					class="flex flex-col gap-3"
					onsubmit={(e) => {
						e.preventDefault();
						void manage('invite', { email, role, allowMultiDevice });
					}}
				>
					<div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
						<div class="flex min-w-0 flex-col gap-1">
							<label for="team-invite-email" class="text-xs font-medium text-foreground">
								{t('team.email')}
							</label>
							<Input
								id="team-invite-email"
								bind:value={email}
								type="email"
								placeholder={t('team.connectEmailPlaceholder')}
								required
								disabled={busy}
								class="!h-11 !rounded-md text-base sm:!h-10 sm:text-sm"
							/>
						</div>
						<div class="flex flex-col gap-1">
							<label for="team-invite-role" class="text-xs font-medium text-foreground">
								{t('team.role')}
							</label>
							<select
								id="team-invite-role"
								bind:value={role}
								disabled={busy}
								class="h-11 cursor-pointer rounded-md border border-border bg-background px-3 text-base text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:h-10 sm:text-sm"
							>
								{#each roles as choice (choice)}
									<option value={choice}>{t('team.' + choice)}</option>
								{/each}
							</select>
						</div>
						<Button
							type="submit"
							variant="primary"
							size="sm"
							loading={busy}
							class="min-h-11 cursor-pointer !rounded-md sm:min-h-10"
						>
							{t('team.invite')}
						</Button>
					</div>

					<label
						for="team-invite-multidevice"
						class="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-background/60 px-3 py-2.5 transition-colors duration-200 hover:border-primary/40"
					>
						<input
							id="team-invite-multidevice"
							type="checkbox"
							bind:checked={allowMultiDevice}
							disabled={busy}
							class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-primary"
						/>
						<span class="min-w-0">
							<span class="block text-xs font-medium text-foreground">
								{t('team.allowMultiDevice')}
							</span>
							<span class="mt-0.5 block text-xs text-muted-foreground">
								{t('team.allowMultiDeviceHint')}
							</span>
						</span>
					</label>
				</form>

				{#if invite}
					<div
						class="flex min-w-0 flex-col gap-3.5 rounded-lg border border-primary/40 bg-primary/5 p-3.5 sm:p-4"
					>
						<div>
							<label for="team-generated-code" class="block text-xs font-medium text-foreground">
								{t('team.inviteCodeLabel')}
							</label>
							<div class="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
								<input
									id="team-generated-code"
									class="h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 font-mono text-base font-semibold tracking-wider text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:h-10 sm:flex-1 sm:text-sm"
									readonly
									value={inviteCode}
									onfocus={(e) => e.currentTarget.select()}
									data-testid="team-generated-code"
								/>
								<Button
									type="button"
									variant="primary"
									size="sm"
									class="min-h-11 shrink-0 cursor-pointer gap-1.5 !rounded-md sm:min-h-10"
									onclick={() => copyText(inviteCode, 'code')}
								>
									{#if copiedCode}
										<Check class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('team.copied')}</span>
									{:else}
										<Copy class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('team.copyCode')}</span>
									{/if}
								</Button>
							</div>
						</div>

						<div class="border-t border-border/60 pt-3">
							<label
								for="team-generated-invite"
								class="block text-xs font-medium text-muted-foreground"
							>
								{t('team.link')}
							</label>
							<div class="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
								<input
									id="team-generated-invite"
									class="h-11 w-full min-w-0 rounded-md border border-border bg-background px-2.5 font-mono text-base text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:h-9 sm:flex-1 sm:text-xs"
									readonly
									value={invite}
									onfocus={(e) => e.currentTarget.select()}
								/>
								<Button
									type="button"
									variant="outline"
									size="sm"
									class="min-h-11 shrink-0 cursor-pointer gap-1.5 !rounded-md sm:min-h-9"
									onclick={() => copyText(invite, 'link')}
								>
									{#if copied}
										<Check class="h-3.5 w-3.5 text-success" aria-hidden="true" />
										<span>{t('team.copied')}</span>
									{:else}
										<Copy class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('team.copyLink')}</span>
									{/if}
								</Button>
							</div>
						</div>
					</div>
				{/if}
			</Card>

			<div class="flex min-w-0 flex-col gap-2.5">
				<h2
					class="text-xs font-semibold tracking-wider text-muted-foreground uppercase tabular-nums"
				>
					{t('team.membersHeading')} ({members.length})
				</h2>
				{#if members.length === 0}
					<p
						class="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground"
					>
						{t('team.membersEmpty')}
					</p>
				{:else}
					<div class="divide-y divide-border rounded-xl border border-border bg-surface">
						{#each members as member (member.email)}
							<div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
								<div class="flex max-w-full min-w-0 items-center gap-3">
									<span
										class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary"
										aria-hidden="true"
									>
										{initialsFor(member.email)}
									</span>
									<span class="truncate text-sm font-medium text-foreground">{member.email}</span>
								</div>
								<div class="flex flex-wrap items-center gap-2">
									<button
										type="button"
										disabled={busy}
										aria-pressed={Boolean(member.allowMultiDevice)}
										aria-label={t('team.multiDeviceToggleAria') + ' ' + member.email}
										title={t('team.allowMultiDeviceHint')}
										onclick={() =>
											manage('member', {
												email: member.email,
												role: member.role,
												allowMultiDevice: !member.allowMultiDevice
											})}
										class="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 {member.allowMultiDevice
											? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
											: 'border-border bg-background text-muted-foreground hover:border-border hover:text-foreground'}"
									>
										<Laptop class="h-3.5 w-3.5" aria-hidden="true" />
										<span>
											{member.allowMultiDevice
												? t('team.multiDeviceBadge')
												: t('team.multiDeviceSingle')}
										</span>
									</button>
									<select
										class="h-11 cursor-pointer rounded-md border border-border bg-background px-2.5 text-base font-medium text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:h-9 sm:text-xs"
										aria-label={t('team.role') + ' ' + member.email}
										disabled={busy}
										value={member.role}
										onchange={(e) =>
											manage('member', { email: member.email, role: e.currentTarget.value })}
									>
										{#each roles as choice (choice)}
											<option value={choice}>{t('team.' + choice)}</option>
										{/each}
									</select>
									<Button
										variant="ghost"
										size="sm"
										disabled={busy}
										class="min-h-11 cursor-pointer gap-1 !rounded-md text-error hover:bg-error/10 hover:text-error sm:min-h-9"
										onclick={() => manage('member', { email: member.email, role: null })}
									>
										<Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
										<span>{t('team.revoke')}</span>
									</Button>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<!-- Tab 2: Activity / Audit Trail -->
	{:else if activeTab === 'activity'}
		<div class="flex min-w-0 flex-col gap-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="min-w-0">
					<h2 class="text-sm font-semibold text-foreground">{t('team.activityHeading')}</h2>
					<p class="text-xs text-muted-foreground">{t('team.activitySubtitle')}</p>
				</div>
				<Button
					variant="outline"
					size="sm"
					loading={loadingAudit}
					class="min-h-11 cursor-pointer gap-1.5 !rounded-md sm:min-h-9"
					onclick={loadAudit}
				>
					<RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
					<span>{t('team.activityRefresh')}</span>
				</Button>
			</div>

			<div class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<input
					type="search"
					bind:value={activityQuery}
					placeholder={t('team.activityFilter')}
					aria-label={t('team.activityFilter')}
					class="h-11 w-full rounded-md border border-border bg-surface pr-3 pl-9 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none sm:h-10 sm:text-sm"
				/>
			</div>

			{#if filteredAudit.length === 0}
				<p
					class="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground"
				>
					{t('team.activityEmpty')}
				</p>
			{:else}
				<div class="divide-y divide-border rounded-xl border border-border bg-surface">
					{#each filteredAudit as entry, idx (`${entry.time}-${idx}`)}
						{@const href = entry.commitSha ? commitUrl(entry.commitSha) : null}
						<div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
							<div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
								<Badge variant={actionBadgeVariant(entry.action, entry.result)} size="sm">
									{entry.action.split(' ')[0]}
								</Badge>
								<span class="min-w-0 font-medium [overflow-wrap:anywhere] text-foreground"
									>{entry.actor}</span
								>
								<span class="min-w-0 [overflow-wrap:anywhere] text-muted-foreground">
									{formatActionLabel(entry.action)}
								</span>
								{#if entry.commitSha}
									{#if href}
										<!-- eslint-disable svelte/no-navigation-without-resolve -->
										<a
											{href}
											target={externalTarget}
											rel="noopener noreferrer"
											class="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-primary hover:underline"
										>
											{entry.commitSha.slice(0, 7)}
											<ExternalLink class="h-3 w-3" aria-hidden="true" />
										</a>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
									{:else}
										<code class="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
											{entry.commitSha.slice(0, 7)}
										</code>
									{/if}
								{/if}
							</div>
							<span class="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
								{formatTime(entry.time)}
							</span>
						</div>
					{/each}
				</div>
			{/if}
		</div>

		<!-- Tab 3: Credential Rotation -->
	{:else}
		<Card class="min-w-0 gap-4 !p-4 shadow-none sm:!p-5">
			<div class="flex items-start gap-2.5">
				<KeyRound class="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
				<div class="min-w-0">
					<h2 class="text-sm font-semibold text-foreground">{t('team.credentialHeading')}</h2>
					<p class="text-xs text-muted-foreground">{t('team.credentialSubtitle')}</p>
				</div>
			</div>
			<form
				class="flex flex-col gap-3 sm:flex-row sm:items-end"
				onsubmit={(e) => {
					e.preventDefault();
					void manage('credential', { token });
				}}
			>
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<label for="team-rotate-token" class="text-xs font-medium text-foreground">
						{t('team.credential')}
					</label>
					<Input
						id="team-rotate-token"
						bind:value={token}
						type="password"
						autocomplete="off"
						required
						disabled={busy}
						class="!h-11 !rounded-md text-base sm:!h-10 sm:text-sm"
					/>
				</div>
				<Button
					type="submit"
					variant="outline"
					size="sm"
					loading={busy}
					class="min-h-11 cursor-pointer !rounded-md sm:min-h-10"
				>
					{t('team.rotate')}
				</Button>
			</form>
		</Card>
	{/if}
</section>
