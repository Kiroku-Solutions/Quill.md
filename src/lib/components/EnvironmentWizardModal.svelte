<!--
	EnvironmentWizardModal.svelte — 2-step mini-wizard for configuring
	scalable `.quill.md/envs/` environments (Languages / Stages / Hybrid).

	Step 1: Pick a preset (Languages with Option B metadata sync, Stages with
	        independent linked-only status, or Hybrid / Custom nested paths).
	Step 2: Add/edit/remove environment definitions (name, relative path,
	        sync policy, default selection), optionally copy & link existing
	        root issues into the configured environments, and apply.
-->
<script lang="ts">
	import Globe from '@lucide/svelte/icons/globe';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import Layers from '@lucide/svelte/icons/layers';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import X from '@lucide/svelte/icons/x';
	import { Alert, Badge, Button, Card, Checkbox, Input, Modal, Select } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import type {
		EnvironmentDef,
		EnvironmentMode,
		EnvironmentsConfig,
		EnvironmentSyncPolicy
	} from '$lib/types';
	import { buildEnvironmentPreset, sanitizeEnvPath } from '$lib/services/environments';

	type PresetKind = 'languages' | 'stages' | 'hybrid';

	interface EditableEnvRow {
		uid: string;
		id: string;
		name: string;
		path: string;
		sync_policy: EnvironmentSyncPolicy;
		group?: string;
		color: string;
	}

	type Props = {
		open: boolean;
		initialConfig?: EnvironmentsConfig | null;
		hasExistingRootIssues?: boolean;
		submitting?: boolean;
		onclose: () => void;
		onapply: (
			envsConfig: EnvironmentsConfig,
			options: { seedFromRoot: boolean }
		) => void | Promise<void>;
	};

	let {
		open = $bindable(),
		initialConfig = null,
		hasExistingRootIssues = true,
		submitting = false,
		onclose,
		onapply
	}: Props = $props();

	const ENV_COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2'] as const;

	let step = $state<1 | 2>(1);
	let selectedPreset = $state<PresetKind>('languages');
	let mode = $state<EnvironmentMode>('languages');
	let rows = $state<EditableEnvRow[]>([]);
	let defaultRowUid = $state<string>('');
	let seedFromRoot = $state<boolean>(true);
	let validationError = $state<string | null>(null);
	let rowCounter = 0;

	const policyOptions = $derived([
		{ id: 'metadata', name: t('environments.wizard.policyMetadata') },
		{ id: 'linked_only', name: t('environments.wizard.policyLinkedOnly') }
	]);

	function nextUid(): string {
		rowCounter += 1;
		return `env-row-${rowCounter}`;
	}

	function loadFromConfig(cfg: EnvironmentsConfig): void {
		mode = cfg.mode;
		const mapped: EditableEnvRow[] = cfg.items.map((item, idx) => ({
			uid: nextUid(),
			id: item.id,
			name: item.name,
			path: item.path,
			sync_policy: item.sync_policy,
			group: item.group,
			color: item.color ?? ENV_COLORS[idx % ENV_COLORS.length]
		}));
		rows = mapped;
		const defaultRow = mapped.find((r) => r.id === cfg.default_env) ?? mapped[0];
		defaultRowUid = defaultRow?.uid ?? '';
		validationError = null;
	}

	function applyPreset(preset: PresetKind): void {
		selectedPreset = preset;
		const built = buildEnvironmentPreset(preset);
		loadFromConfig(built);
	}

	// Re-initialize modal state each time it opens.
	let wasOpen = false;
	$effect(() => {
		if (open && !wasOpen) {
			wasOpen = true;
			validationError = null;
			if (initialConfig?.enabled && initialConfig.items.length > 0) {
				loadFromConfig(initialConfig);
				seedFromRoot = false;
				step = 2;
			} else {
				applyPreset('languages');
				seedFromRoot = hasExistingRootIssues;
				step = 1;
			}
		} else if (!open && wasOpen) {
			wasOpen = false;
		}
	});

	function handleSelectPreset(preset: PresetKind): void {
		applyPreset(preset);
	}

	function handleContinueToStep2(): void {
		if (rows.length === 0) {
			applyPreset(selectedPreset);
		}
		step = 2;
	}

	function handleAddRow(): void {
		const idx = rows.length + 1;
		const defaultPolicy: EnvironmentSyncPolicy = mode === 'languages' ? 'metadata' : 'linked_only';
		const newRow: EditableEnvRow = {
			uid: nextUid(),
			id: '',
			name: '',
			path: `env-${idx}`,
			sync_policy: defaultPolicy,
			color: ENV_COLORS[(idx - 1) % ENV_COLORS.length]
		};
		rows = [...rows, newRow];
		if (!defaultRowUid) {
			defaultRowUid = newRow.uid;
		}
		validationError = null;
	}

	function handleRemoveRow(uid: string): void {
		if (rows.length <= 1) return;
		rows = rows.filter((r) => r.uid !== uid);
		if (defaultRowUid === uid) {
			defaultRowUid = rows[0]?.uid ?? '';
		}
		validationError = null;
	}

	function rowPathError(rawPath: string): string | null {
		if (!rawPath.trim()) return t('environments.wizard.errorInvalidPath');
		try {
			sanitizeEnvPath(rawPath);
			return null;
		} catch {
			return t('environments.wizard.errorInvalidPath');
		}
	}

	function deriveEnvId(sanitizedPath: string, usedIds: string[]): string {
		const base = sanitizedPath.replace(/\//g, '-').toLowerCase();
		let candidate = base || 'env';
		let suffix = 2;
		while (usedIds.includes(candidate)) {
			candidate = `${base}-${suffix}`;
			suffix += 1;
		}
		usedIds.push(candidate);
		return candidate;
	}

	async function handleSubmit(): Promise<void> {
		validationError = null;
		if (rows.length === 0) {
			validationError = t('environments.wizard.errorEmptyList');
			return;
		}

		const seenPaths: string[] = [];
		const usedIds: string[] = [];
		const builtItems: EnvironmentDef[] = [];
		let resolvedDefaultId = '';

		for (const row of rows) {
			const trimmedName = row.name.trim();
			if (!trimmedName) {
				validationError = t('environments.wizard.errorEmptyName');
				return;
			}

			let sanitizedPath: string;
			try {
				sanitizedPath = sanitizeEnvPath(row.path);
			} catch {
				validationError = t('environments.wizard.errorInvalidPath');
				return;
			}

			if (seenPaths.includes(sanitizedPath)) {
				validationError = t('environments.wizard.errorDuplicatePath');
				return;
			}
			seenPaths.push(sanitizedPath);

			const trimmedExistingId = row.id.trim();
			let id: string;
			if (trimmedExistingId && !usedIds.includes(trimmedExistingId)) {
				usedIds.push(trimmedExistingId);
				id = trimmedExistingId;
			} else {
				id = deriveEnvId(sanitizedPath, usedIds);
			}
			const segments = sanitizedPath.split('/');
			const derivedGroup = segments.length > 1 ? segments[0] : row.group;

			const def: EnvironmentDef = {
				id,
				name: trimmedName,
				path: sanitizedPath,
				sync_policy: row.sync_policy,
				...(derivedGroup ? { group: derivedGroup } : {}),
				...(row.color ? { color: row.color } : {})
			};
			builtItems.push(def);

			if (row.uid === defaultRowUid) {
				resolvedDefaultId = id;
			}
		}

		const envsConfig: EnvironmentsConfig = {
			enabled: true,
			mode,
			default_env: resolvedDefaultId || builtItems[0].id,
			items: builtItems
		};

		await onapply(envsConfig, { seedFromRoot });
	}
</script>

<Modal bind:open {onclose} class="max-w-3xl">
	<div class="flex flex-col gap-6" data-testid="environment-wizard-modal">
		<!-- Header -->
		<div class="flex items-start justify-between gap-4 border-b border-border pb-4">
			<div class="flex flex-col gap-1">
				<div class="flex items-center gap-2">
					<h2 class="text-xl font-bold text-foreground">
						{t('environments.wizard.title')}
					</h2>
					<Badge variant="primary" size="sm">
						{step === 1 ? t('environments.wizard.step1Badge') : t('environments.wizard.step2Badge')}
					</Badge>
				</div>
				<p class="text-sm text-muted-foreground">
					{t('environments.wizard.subtitle')}
				</p>
			</div>
			<button
				type="button"
				aria-label={t('environments.wizard.cancel')}
				class="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
				onclick={onclose}
			>
				<X class="h-5 w-5" aria-hidden="true" />
			</button>
		</div>

		{#if step === 1}
			<!-- Step 1: Choose Preset -->
			<div class="flex flex-col gap-4">
				<h3 class="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
					{t('environments.wizard.choosePreset')}
				</h3>

				<div class="grid grid-cols-1 gap-3 md:grid-cols-3">
					<button
						type="button"
						class="text-left focus-visible:outline-none"
						onclick={() => handleSelectPreset('languages')}
						data-testid="preset-languages"
					>
						<Card
							compact
							class="h-full gap-3 transition-all hover:border-primary/60 {selectedPreset ===
							'languages'
								? 'border-primary ring-2 ring-primary/30'
								: ''}"
						>
							<div class="flex items-center justify-between gap-2">
								<Globe class="h-5 w-5 text-primary" aria-hidden="true" />
								<Badge variant="primary" size="sm">
									{t('environments.wizard.presetLanguagesBadge')}
								</Badge>
							</div>
							<div class="flex flex-col gap-1">
								<span class="font-semibold text-foreground">
									{t('environments.wizard.presetLanguagesTitle')}
								</span>
								<span class="text-xs leading-relaxed text-muted-foreground">
									{t('environments.wizard.presetLanguagesDesc')}
								</span>
							</div>
						</Card>
					</button>

					<button
						type="button"
						class="text-left focus-visible:outline-none"
						onclick={() => handleSelectPreset('stages')}
						data-testid="preset-stages"
					>
						<Card
							compact
							class="h-full gap-3 transition-all hover:border-primary/60 {selectedPreset ===
							'stages'
								? 'border-primary ring-2 ring-primary/30'
								: ''}"
						>
							<div class="flex items-center justify-between gap-2">
								<GitBranch class="h-5 w-5 text-warning" aria-hidden="true" />
								<Badge variant="warning" size="sm">
									{t('environments.wizard.presetStagesBadge')}
								</Badge>
							</div>
							<div class="flex flex-col gap-1">
								<span class="font-semibold text-foreground">
									{t('environments.wizard.presetStagesTitle')}
								</span>
								<span class="text-xs leading-relaxed text-muted-foreground">
									{t('environments.wizard.presetStagesDesc')}
								</span>
							</div>
						</Card>
					</button>

					<button
						type="button"
						class="text-left focus-visible:outline-none"
						onclick={() => handleSelectPreset('hybrid')}
						data-testid="preset-hybrid"
					>
						<Card
							compact
							class="h-full gap-3 transition-all hover:border-primary/60 {selectedPreset ===
							'hybrid'
								? 'border-primary ring-2 ring-primary/30'
								: ''}"
						>
							<div class="flex items-center justify-between gap-2">
								<Layers class="h-5 w-5 text-success" aria-hidden="true" />
								<Badge variant="success" size="sm">
									{t('environments.wizard.presetHybridBadge')}
								</Badge>
							</div>
							<div class="flex flex-col gap-1">
								<span class="font-semibold text-foreground">
									{t('environments.wizard.presetHybridTitle')}
								</span>
								<span class="text-xs leading-relaxed text-muted-foreground">
									{t('environments.wizard.presetHybridDesc')}
								</span>
							</div>
						</Card>
					</button>
				</div>
			</div>

			<!-- Step 1 Footer -->
			<div class="flex items-center justify-end gap-3 border-t border-border pt-4">
				<Button variant="outline" size="sm" onclick={onclose}>
					{t('environments.wizard.cancel')}
				</Button>
				<Button variant="primary" size="sm" onclick={handleContinueToStep2}>
					<span>{t('environments.wizard.continue')}</span>
					<ChevronRight class="ml-1 h-4 w-4" aria-hidden="true" />
				</Button>
			</div>
		{:else}
			<!-- Step 2: Configure Items -->
			<div class="flex flex-col gap-4">
				<div class="flex items-center justify-between gap-2">
					<h3 class="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
						{t('environments.wizard.configureTitle')}
					</h3>
					<Button variant="outline" size="sm" onclick={handleAddRow}>
						<Plus class="mr-1 h-4 w-4" aria-hidden="true" />
						<span>{t('environments.wizard.addEnv')}</span>
					</Button>
				</div>

				<Alert variant="info">
					{t('environments.wizard.syncPolicyInfo')}
				</Alert>

				{#if validationError}
					<Alert variant="error">
						{validationError}
					</Alert>
				{/if}

				<div class="flex flex-col gap-3">
					{#each rows as row (row.uid)}
						<Card compact class="gap-3">
							<div class="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-start">
								<div class="flex flex-col gap-1 md:col-span-4">
									<span class="text-xs font-medium text-muted-foreground">
										{t('environments.wizard.fieldName')}
									</span>
									<Input
										bind:value={row.name}
										placeholder={t('environments.wizard.fieldNamePlaceholder')}
										class="h-10 text-sm"
									/>
								</div>

								<div class="flex flex-col gap-1 md:col-span-3">
									<span class="text-xs font-medium text-muted-foreground">
										{t('environments.wizard.fieldPath')}
									</span>
									<Input
										bind:value={row.path}
										placeholder={t('environments.wizard.fieldPathPlaceholder')}
										error={row.path.length > 0 ? rowPathError(row.path) : null}
										class="h-10 font-mono text-sm"
									/>
								</div>

								<div class="flex flex-col gap-1 md:col-span-4">
									<span class="text-xs font-medium text-muted-foreground">
										{t('environments.wizard.fieldSyncPolicy')}
									</span>
									<Select
										bind:value={row.sync_policy}
										options={policyOptions}
										class="h-10 text-sm"
									/>
								</div>

								<div class="flex items-center justify-end gap-1 pt-5 md:col-span-1">
									<button
										type="button"
										disabled={rows.length <= 1}
										aria-label={t('environments.wizard.removeEnv')}
										class="rounded-md p-2 text-muted-foreground transition-colors hover:bg-error/10 hover:text-error disabled:cursor-not-allowed disabled:opacity-40"
										onclick={() => handleRemoveRow(row.uid)}
									>
										<Trash2 class="h-4 w-4" aria-hidden="true" />
									</button>
								</div>
							</div>

							<div class="flex items-center justify-between border-t border-border/60 pt-2">
								<div class="flex items-center gap-2">
									<span
										class="inline-block h-2.5 w-2.5 rounded-full"
										style="background-color: {row.color};"
										aria-hidden="true"
									></span>
									<code class="text-xs text-muted-foreground">
										.quill.md/envs/{row.path.trim() || '...'}
									</code>
								</div>

								{#if defaultRowUid === row.uid}
									<Badge variant="primary" size="sm">
										{t('environments.wizard.defaultBadge')}
									</Badge>
								{:else}
									<button
										type="button"
										class="text-xs font-medium text-primary hover:underline"
										onclick={() => (defaultRowUid = row.uid)}
									>
										{t('environments.wizard.setDefault')}
									</button>
								{/if}
							</div>
						</Card>
					{/each}
				</div>

				<div class="rounded-xl border border-border bg-surface/60 p-4">
					<Checkbox bind:checked={seedFromRoot} label={t('environments.wizard.seedFromRoot')} />
				</div>
			</div>

			<!-- Step 2 Footer -->
			<div class="flex items-center justify-between gap-3 border-t border-border pt-4">
				<Button variant="ghost" size="sm" onclick={() => (step = 1)} disabled={submitting}>
					<ChevronLeft class="mr-1 h-4 w-4" aria-hidden="true" />
					<span>{t('environments.wizard.back')}</span>
				</Button>
				<div class="flex items-center gap-2">
					<Button variant="outline" size="sm" onclick={onclose} disabled={submitting}>
						{t('environments.wizard.cancel')}
					</Button>
					<Button
						variant="primary"
						size="sm"
						loading={submitting}
						onclick={handleSubmit}
						data-testid="environment-wizard-apply"
					>
						{t('environments.wizard.apply')}
					</Button>
				</div>
			</div>
		{/if}
	</div>
</Modal>
