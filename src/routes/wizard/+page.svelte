<!--
	Wizard — first-run template setup (FR-11 / UC-5, sub-phase 6H
	re-skin).

	Triggered when the home page's "Open local folder" flow detects a
	missing `.quill.md/config.json` — see `+page.svelte`. The route is
	also reachable directly via `/wizard` for users who want to
	re-run the wizard over an existing project (the route is tolerant
	of an already-set-up repo and offers to leave existing files in
	place; see `wizard.ts:writeWizardSetup`).

	Paths:
	  - "Use built-in templates" → checklist of the four built-in
	    templates (Epic / User Story / Task / Bug). At least one
	    must be selected to enable the Apply button.
	  - "Create your own" → the future in-app template editor. The
	    button is disabled with a tooltip "Coming soon"; FR-11 only
	    requires the built-in path to be functional.

	On Apply:
	  1. `writeWizardSetup(adapter, selectedIds, { overwriteConfig: true })`
	  2. Re-load config + templates through the stores
	  3. `goto('/local')` — the user is now on the main surface.

	Sub-phase 6H replaces the daisyUI-only markup with the 6B primitives
	(Card, Button, Alert, Badge, Radio, Checkbox) + 6A tokens. Logic is
	unchanged.
-->
<script lang="ts">
	import { getStores } from '$lib/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import { Alert, Button } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { i18n } from '$lib/ui/i18n/store.svelte';
	import { FRAMEWORK_PRESETS } from '$lib/services/framework-presets';
	import { FRAMEWORK_PRESETS_ES } from '$lib/services/framework-presets.es';
	import { defaultConfig } from '$lib/services/built-in-templates';
	import { writeWizardSetup } from '$lib/services/wizard';
	import TemplateEditor from '$lib/components/TemplateEditor.svelte';
	import type { Template } from '$lib/types/index';

	const stores = getStores();

	type Path = 'builtin' | 'custom';
	let path = $state<Path>('builtin');
	let selectedPresetId = $state<string | null>(null);
	let isApplying = $state(false);
	let applyError = $state<string | null>(null);

	const activePresets = $derived(i18n.locale === 'es' ? FRAMEWORK_PRESETS_ES : FRAMEWORK_PRESETS);

	const selectedPreset = $derived(activePresets.find((preset) => preset.id === selectedPresetId));
	const canApply = $derived(path === 'builtin' && selectedPresetId !== null && !isApplying);
	const activeAdapter = $derived(
		stores.mode.localAdapter ?? (!stores.mode.isReadOnly ? stores.mode.remoteAdapter : null)
	);
	const targetRoute = $derived(
		stores.mode.mode === 'remote' ? resolve('/remote') : resolve('/local')
	);

	onMount(() => {
		// If the wizard is opened without a writable adapter (local or remote),
		// send the user back home — the wizard cannot write anywhere.
		if (activeAdapter === null) {
			void goto(resolve('/'));
		}
	});

	async function flushIfRemote(): Promise<void> {
		if (stores.mode.mode === 'remote' && stores.mode.commitQueue.active) {
			await stores.mode.commitQueue.flushNow(
				'chore(quill.md): initialize project via wizard [skip ci]'
			);
		}
	}

	async function apply(): Promise<void> {
		const adapter = activeAdapter;
		if (!adapter) {
			applyError = t('wizard.noFolder');
			return;
		}
		const preset = selectedPreset;
		if (!preset) return;

		isApplying = true;
		applyError = null;
		try {
			await writeWizardSetup(adapter, preset.templates, {
				overwriteConfig: true,
				overwriteTemplates: true,
				config: preset.config
			});
			await flushIfRemote();
			// Re-load the affected stores so the UI reflects the new files.
			await Promise.all([stores.config.load(), stores.templates.load()]);
			await stores.issues.load();
			await goto(targetRoute);
		} catch (cause) {
			applyError = (cause as Error).message;
		} finally {
			isApplying = false;
		}
	}

	async function applyCustomTemplate(tmpl: Template): Promise<void> {
		const adapter = activeAdapter;
		if (!adapter) {
			applyError = t('wizard.noFolder');
			return;
		}
		isApplying = true;
		applyError = null;
		try {
			await writeWizardSetup(adapter, [tmpl], {
				overwriteConfig: true,
				overwriteTemplates: true,
				config: defaultConfig()
			});
			await flushIfRemote();
			await Promise.all([stores.config.load(), stores.templates.load()]);
			await stores.issues.load();
			await goto(targetRoute);
		} catch (cause) {
			applyError = (cause as Error).message;
		} finally {
			isApplying = false;
		}
	}

	function cancel(): void {
		void goto(resolve('/'));
	}
</script>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:gap-8 sm:px-8 sm:py-12">
	<header class="max-w-2xl">
		<h1 class="font-display text-3xl font-bold tracking-tight text-balance sm:text-4xl">
			{t('wizard.headTitle')}
		</h1>
		<p class="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
			{t('wizard.headBody')}
		</p>
	</header>

	<fieldset class="min-w-0">
		<legend class="mb-3 text-sm font-semibold">{t('wizard.step1Title')}</legend>
		<div class="grid gap-3 sm:grid-cols-2">
			{@render setupOption(
				'builtin',
				t('wizard.builtinTitle'),
				t('wizard.builtinBody'),
				t('wizard.builtinAria')
			)}
			{@render setupOption(
				'custom',
				t('wizard.customTitle'),
				t('wizard.customBody'),
				t('wizard.customAria')
			)}
		</div>
	</fieldset>

	{#if path === 'builtin'}
		<section data-testid="wizard-template-picker" aria-labelledby="preset-heading">
			<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
				<h2 id="preset-heading" class="text-base font-semibold">{t('wizard.step2Title')}</h2>
				<p class="text-sm text-muted-foreground tabular-nums">
					{t('wizard.presetCount', { n: activePresets.length })}
				</p>
			</div>
			<div class="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
				<div
					class="dark preset-panel max-h-60 space-y-1 overflow-y-auto rounded-xl border border-border bg-surface p-2 text-foreground sm:max-h-72"
				>
					{#each activePresets as preset (preset.id)}
						<label
							class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-sm font-medium transition-colors duration-[var(--motion-fast)] hover:bg-foreground/5 has-[:checked]:border-primary/40 has-[:checked]:bg-muted/55 has-[:focus-visible]:border-primary"
							data-testid="wizard-preset-{preset.id}"
						>
							<input
								type="radio"
								name="preset"
								value={preset.id}
								checked={selectedPresetId === preset.id}
								class="sr-only"
								aria-label={t('wizard.selectFrameworkAria', { name: preset.name })}
								onchange={() => (selectedPresetId = preset.id)}
							/>
							<span class="min-w-0 flex-1 break-words">{preset.name}</span>
							{#if selectedPresetId === preset.id}
								<Check class="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
							{/if}
						</label>
					{/each}
				</div>

				<section
					aria-label={t('wizard.previewTitle')}
					aria-live="polite"
					class="dark preset-panel min-w-0 rounded-xl border border-border bg-surface p-4 text-foreground sm:p-5"
					data-testid="wizard-preset-preview"
				>
					{#if selectedPreset}
						<h3 class="font-display text-xl font-semibold tracking-tight">{selectedPreset.name}</h3>
						<div class="mt-4 grid gap-4 sm:grid-cols-2">
							<div class="min-w-0">
								<h4 class="text-xs font-semibold text-muted-foreground">
									{t('wizard.previewStatuses')}
								</h4>
								<ul class="mt-2 flex flex-wrap gap-1.5">
									{#each selectedPreset.config.statuses as status (status.id)}
										<li
											class="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs leading-snug break-words"
										>
											<span
												class="h-2 w-2 shrink-0 rounded-full"
												style:background-color={status.color}
												aria-hidden="true"
											></span>
											<span class="min-w-0">{status.name}</span>
										</li>
									{/each}
								</ul>
							</div>
							<div class="min-w-0">
								<h4 class="text-xs font-semibold text-muted-foreground">
									{t('wizard.previewTypes')}
								</h4>
								<ul class="mt-2 flex flex-wrap gap-1.5">
									{#each selectedPreset.templates as template (template.id)}
										<li
											class="max-w-full rounded-md bg-muted/65 px-2 py-1 text-xs leading-snug break-words"
										>
											{template.name}
										</li>
									{/each}
								</ul>
							</div>
						</div>
						<details class="mt-4 border-t border-border pt-3 text-sm">
							<summary
								class="w-fit cursor-pointer rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary"
							>
								{t('wizard.aboutPreset')}
							</summary>
							<p class="mt-2 text-sm leading-relaxed text-muted-foreground">
								{selectedPreset.description}
							</p>
						</details>
					{:else}
						<h3 class="text-base font-semibold">{t('wizard.previewTitle')}</h3>
						<p class="mt-2 text-sm leading-relaxed text-muted-foreground">
							{t('wizard.previewEmpty')}
						</p>
					{/if}
				</section>
			</div>
		</section>
	{:else}
		<div class="rounded-xl border border-border bg-surface p-3 sm:p-5">
			<TemplateEditor onsave={applyCustomTemplate} oncancel={() => (path = 'builtin')} />
		</div>
	{/if}

	{#if applyError}
		<Alert variant="error">{t('wizard.applyError', { msg: applyError })}</Alert>
	{/if}

	{#if path === 'builtin'}
		<div class="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
			<Button variant="ghost" onclick={cancel}>{t('wizard.cancel')}</Button>
			<Button
				variant="primary"
				disabled={!canApply}
				loading={isApplying}
				onclick={apply}
				data-testid="wizard-apply"
				class="min-h-11 !rounded-md"
			>
				{isApplying ? t('wizard.applying') : t('wizard.applyButton')}
			</Button>
		</div>
	{/if}
</div>

{#snippet setupOption(option: Path, title: string, description: string, label: string)}
	<label
		class="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-colors duration-[var(--motion-fast)] hover:border-primary/40 has-[:checked]:border-primary/45 has-[:checked]:bg-muted/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
	>
		<input
			type="radio"
			name="wizard-path"
			value={option}
			checked={path === option}
			class="mt-0.5 h-4 w-4 shrink-0 accent-primary"
			aria-label={label}
			onchange={() => (path = option)}
		/>
		<span class="min-w-0">
			<span class="block font-semibold">{title}</span>
			<span class="mt-1 block text-sm leading-relaxed text-muted-foreground">{description}</span>
		</span>
	</label>
{/snippet}

<style>
	.preset-panel {
		--color-surface: var(--surface);
		--color-background: var(--background);
		--color-foreground: var(--foreground);
		--color-muted: var(--muted);
		--color-muted-foreground: var(--muted-foreground);
		--color-border: var(--border);
		--color-primary: var(--primary);
	}
</style>
