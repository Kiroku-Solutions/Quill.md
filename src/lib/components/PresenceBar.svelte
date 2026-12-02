<script lang="ts">
	import type { CollabPresenceStore } from '$lib/collab/awareness-store.svelte';
	import { t } from '$lib/ui/strings';
	import Tooltip from '$lib/ui/Tooltip.svelte';

	type Props = {
		presence: CollabPresenceStore;
	};

	let { presence }: Props = $props();

	function getInitials(name: string): string {
		if (!name) return '?';
		return (
			name
				.trim()
				.split(/\s+/)
				.map((word) => word.charAt(0))
				.join('')
				.toUpperCase()
				.slice(0, 2) || '?'
		);
	}
</script>

{#if presence.peerCount > 0}
	<ul
		class="isolate flex items-center -space-x-1.5"
		aria-label={t('collab.presenceAria')}
		data-testid="presence-bar"
	>
		{#each presence.peers.slice(0, 4) as peer, i (peer.clientId)}
			{@const name = i === 0 ? `${peer.name} (${t('collab.you')})` : peer.name}
			<li class="relative hover:z-10" title={name}>
				<Tooltip text={name} position="bottom">
					<span
						class="avatar flex size-8 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm ring-2 ring-surface"
						style:--peer-color={peer.color}
						aria-hidden="true"
					>
						{getInitials(peer.name)}
					</span>
				</Tooltip>
			</li>
		{/each}
		{#if presence.peers.length > 4}
			{@const names = presence.peers
				.slice(4)
				.map((peer) => peer.name)
				.join(', ')}
			<li class="relative hover:z-10" title={names}>
				<span
					class="flex size-8 items-center justify-center rounded-full bg-muted text-[11px] font-semibold ring-2 ring-surface"
					aria-hidden="true">+{presence.peers.length - 4}</span
				>
				<span class="sr-only">{names}</span>
			</li>
		{/if}
	</ul>
{/if}

<style>
	.avatar {
		background: color-mix(in srgb, var(--peer-color, var(--primary)) 55%, black);
	}
</style>
