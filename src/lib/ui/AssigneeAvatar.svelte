<script lang="ts">
	import UserRound from '@lucide/svelte/icons/user-round';
	import { fallbackColor } from './colors';
	import { t } from './strings';

	let { name, identity }: { name?: string | null; identity?: string | null } = $props();
	const initials = $derived(
		name
			?.trim()
			.split(/[\s._-]+/u)
			.filter(Boolean)
			.slice(0, 2)
			.map((word) => Array.from(word)[0])
			.join('')
			.toLocaleUpperCase() ?? ''
	);
</script>

<span
	class="avatar"
	class:assigned={Boolean(initials)}
	title={name || t('formFields.assigneePlaceholder')}
	aria-hidden="true"
	style:--owner-color={fallbackColor(identity || name || '')}
>
	{#if initials}
		{initials}
	{:else}
		<UserRound class="size-3.5" />
	{/if}
</span>

<style>
	.avatar {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 1.625rem;
		height: 1.625rem;
		border-radius: 50%;
		border: 1px solid var(--border);
		color: var(--muted-foreground);
		font-size: 0.75rem;
		font-weight: 700;
	}
	.assigned {
		border-color: transparent;
		background: color-mix(in srgb, var(--owner-color) 59%, black);
		color: white;
	}
</style>
