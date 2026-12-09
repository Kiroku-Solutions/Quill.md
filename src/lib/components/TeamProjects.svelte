<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Alert, Button, Card } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { teamProjects, teamRequest, type TeamMember } from '$lib/adapters/team';
	import { brandRepoUrl, brandBranch } from '$lib/adapters/remote';
	import { getStores } from '$lib/state';
	const stores = getStores();
	let projects = $state<TeamMember[]>([]);
	let proxyAvailable = $state(false);
	let setupKeyRequired = $state(false);
	let invitation = $state('');
	let repoInput = $state('');
	let branchInput = $state('quill-md');
	let emailInput = $state('');
	let tokenInput = $state('');
	let setupKeyInput = $state('');
	let busy = $state(false);
	let error = $state('');
	const field = 'min-h-10 w-full rounded border border-border bg-background px-3 text-sm';
	onMount(() => {
		const key = new URLSearchParams(location.hash.slice(1)).get('team-invite');
		if (key) {
			invitation = key;
			history.replaceState(history.state, '', location.pathname + location.search);
		}
		void teamProjects()
			.then((res) => {
				proxyAvailable = true;
				projects = res.projects;
				setupKeyRequired = res.setupKeyRequired;
			})
			.catch(() => {
				if (key) error = t('team.failed');
			});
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
	async function enter(member?: TeamMember) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			if (member) await open(member);
			else {
				const { project } = await teamRequest<{ project: string }>('redeem', { key: invitation });
				invitation = '';
				const res = await teamProjects();
				projects = res.projects;
				const invited = projects.find((item) => item.project === project);
				if (!invited) throw new Error(t('team.denied'));
				await open(invited);
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
		}
	}
	async function connect(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		error = '';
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
			await open(created);
		} catch (cause) {
			const status = (cause as { status?: number })?.status;
			error =
				status === 409
					? t('team.connectConflict')
					: cause instanceof Error
						? cause.message
						: t('team.failed');
		} finally {
			busy = false;
		}
	}
</script>

{#if invitation || projects.length || proxyAvailable || error}
	<Card class="gap-3 !p-5">
		<h2 class="text-lg font-semibold">{t('team.projects')}</h2>
		{#if invitation}<Button loading={busy} onclick={() => enter()}>{t('team.accept')}</Button>{/if}
		{#each projects as member (member.project)}
			<Button variant="outline" disabled={busy} onclick={() => enter(member)}
				>{member.repository} · {t('team.' + member.role)}</Button
			>
		{/each}
		{#if proxyAvailable}
			<details class="rounded border border-border p-3" data-testid="team-connect-details">
				<summary class="cursor-pointer text-sm font-medium">{t('team.connectTitle')}</summary>
				<form class="mt-3 grid gap-3 sm:grid-cols-2" onsubmit={connect}>
					<label class="grid gap-1 text-xs font-medium sm:col-span-2">
						<span>{t('team.connectRepo')}</span>
						<input
							class={field}
							type="url"
							bind:value={repoInput}
							placeholder="https://github.com/owner/repo"
							required
							disabled={busy}
						/>
					</label>
					<label class="grid gap-1 text-xs font-medium">
						<span>{t('team.connectEmail')}</span>
						<input class={field} type="email" bind:value={emailInput} required disabled={busy} />
					</label>
					<label class="grid gap-1 text-xs font-medium">
						<span>{t('team.connectBranch')}</span>
						<input class={field} type="text" bind:value={branchInput} required disabled={busy} />
					</label>
					<label class="grid gap-1 text-xs font-medium sm:col-span-2">
						<span>{t('team.connectToken')}</span>
						<input
							class={field}
							type="password"
							autocomplete="off"
							bind:value={tokenInput}
							required
							disabled={busy}
						/>
					</label>
					{#if setupKeyRequired}
						<label class="grid gap-1 text-xs font-medium sm:col-span-2">
							<span>{t('team.connectSetupKey')}</span>
							<input
								class={field}
								type="password"
								autocomplete="off"
								bind:value={setupKeyInput}
								required
								disabled={busy}
							/>
						</label>
					{/if}
					<div class="sm:col-span-2">
						<Button type="submit" loading={busy} data-testid="team-connect-submit">
							{t('team.connectSubmit')}
						</Button>
					</div>
				</form>
			</details>
		{/if}
		{#if error}<Alert variant="error">{error}</Alert>{/if}
	</Card>
{/if}
