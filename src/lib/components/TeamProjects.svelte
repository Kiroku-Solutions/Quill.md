<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Alert, Button, Card } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { teamRequest, type TeamMember } from '$lib/adapters/team';
	import { brandRepoUrl, brandBranch } from '$lib/adapters/remote';
	import { getStores } from '$lib/state';
	const stores = getStores();
	let projects = $state<TeamMember[]>([]);
	let invitation = $state('');
	let busy = $state(false);
	let error = $state('');
	onMount(() => {
		const key = new URLSearchParams(location.hash.slice(1)).get('team-invite');
		if (key) {
			invitation = key;
			history.replaceState(history.state, '', location.pathname + location.search);
		}
		void teamRequest<TeamMember[]>('projects')
			.then((list) => {
				if (Array.isArray(list)) projects = list;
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
				projects = await teamRequest<TeamMember[]>('projects');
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
</script>

{#if invitation || projects.length || error}
	<Card class="gap-3 !p-5">
		<h2 class="text-lg font-semibold">{t('team.projects')}</h2>
		{#if invitation}<Button loading={busy} onclick={() => enter()}>{t('team.accept')}</Button>{/if}
		{#each projects as member (member.project)}
			<Button variant="outline" disabled={busy} onclick={() => enter(member)}
				>{member.repository} · {t('team.' + member.role)}</Button
			>
		{/each}
		{#if error}<Alert variant="error">{error}</Alert>{/if}
	</Card>
{/if}
