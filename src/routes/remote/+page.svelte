<!--
	Remote view (sub-phase 6F → Remote Edit Mode cut-over). Same
	three-region chrome as the local view (AppShell → TopBar + LeftRail
	+ main canvas), now write-capable. The EditToolbar (cut-over) sits
	at the top of the canvas and provides:
	  - "New issue" / "Import .md" / "Refresh" / "Push now" (when the
	    commit queue has pending writes)
	  - Provider pill, edit-branch label, pending-write badge
	  - "Sign out" affordance (modeStore.signOut + goto('/'))

	The onMount guard ensures we redirect to `/` if the user lands on
	the remote route without an active remote session (e.g. deep link
	with the session already signed out). The guard is non-blocking
	during SSR (`goto` from `$app/navigation` is browser-only).
-->
<script lang="ts">
	import { getStores } from '$lib/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import EditorPanel from '$lib/components/EditorPanel.svelte';
	import DeployProtectionCard from '$lib/components/DeployProtectionCard.svelte';
	import FilterUrlSync from '$lib/components/FilterUrlSync.svelte';
	import TeamMembers from '$lib/components/TeamMembers.svelte';
	import TeamSessionNotice from '$lib/components/TeamSessionNotice.svelte';
	import EditToolbar from '$lib/components/EditToolbar.svelte';

	import WorkspaceView from '$lib/components/WorkspaceView.svelte';

	const stores = getStores();

	onMount(async () => {
		if (stores.mode.mode !== 'remote') {
			await goto(resolve('/'));
		} else if (stores.config.config === null && !stores.mode.isReadOnly) {
			await goto(resolve('/wizard'));
		}
	});
</script>

<div class="flex h-full min-h-0 flex-col">
	<FilterUrlSync />
	<EditToolbar />
	{#if stores.mode.teamMember}
		{#key stores.mode.teamMember.project}
			<TeamSessionNotice member={stores.mode.teamMember} />
		{/key}
	{/if}

	<div
		class="min-h-0 flex-1 overflow-y-auto {['graph', 'wiki', 'adr', 'todo'].includes(
			stores.view.view
		)
			? ''
			: 'pb-12'}"
	>
		{#if stores.mode.branchCreated && stores.view.view !== 'deploy'}
			<DeployProtectionCard variant="banner" ondismiss={() => stores.mode.dismissBranchCreated()} />
		{/if}
		{#if stores.view.view === 'deploy'}
			<DeployProtectionCard variant="page" />
		{:else if stores.view.view === 'roles' && stores.mode.teamMember?.role === 'admin'}
			<TeamMembers
				project={stores.mode.teamMember.project}
				repository={stores.mode.teamMember.repository}
			/>
		{:else}
			<WorkspaceView view={stores.view.view} />
		{/if}
	</div>

	<EditorPanel />
</div>
