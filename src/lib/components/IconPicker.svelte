<script lang="ts">
	import * as Icons from '@lucide/svelte';
	import { t } from '$lib/ui/strings';

	let { value = $bindable('file-text') } = $props<{ value?: string }>();

	// S+ Tier preset icons
	const PRESET_ICONS = [
		'file-text',
		'file',
		'check-square',
		'bug',
		'flame',
		'book-open',
		'milestone',
		'zap',
		'star',
		'rocket',
		'shield',
		'target',
		'alert-triangle',
		'lightbulb',
		'compass',
		'flag',
		'activity',
		'layers',
		'box',
		'cpu',
		'database',
		'globe',
		'hash',
		'heart'
	];

	function selectIcon(icon: string) {
		value = icon;
	}

	function kebabToPascal(str: string) {
		return str
			.split('-')
			.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
			.join('');
	}

	function getLucideComponent(name: string) {
		const pascalName = kebabToPascal(name);
		return (
			(Icons as unknown as Record<string, typeof Icons.FileText>)[pascalName] || Icons.FileText
		);
	}
</script>

<div class="flex flex-col gap-2">
	<span class="text-sm font-medium">{t('templateEditor.icon')}</span>
	<div class="flex flex-wrap justify-start gap-2 rounded-lg border border-border bg-surface/50 p-3">
		{#each PRESET_ICONS as iconName (iconName)}
			{@const IconComponent = getLucideComponent(iconName)}
			{@const isSelected = value === iconName}
			<button
				type="button"
				class="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition-all duration-[var(--motion-fast)] ease-[var(--ease-out)] sm:h-10 sm:w-10
					{isSelected
					? 'scale-110 bg-primary text-primary-foreground'
					: 'text-muted-foreground hover:scale-105 hover:bg-muted hover:text-foreground'}"
				onclick={() => selectIcon(iconName)}
				aria-label={iconName}
				aria-pressed={isSelected}
				title={iconName}
			>
				<IconComponent size={20} strokeWidth={isSelected ? 2.5 : 2} aria-hidden="true" />
			</button>
		{/each}
	</div>
</div>
