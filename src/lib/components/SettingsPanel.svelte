<!--
	SettingsPanel.svelte — hero Settings surface (sub-phase 6H, ERS §4.1.5).

	Slide-in side drawer from the right edge. ESC and × close. Re-uses the
	6D `<RecentFoldersList />` for the forget affordance and the
	6E `<EmptyTrashModal />` for the empty-trash command. The CORS proxy
	field is `readonly`; the writer is a follow-up.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { getStores } from '$lib/state';
	import { readPat } from '$lib/state/pat-storage';
	import { Alert, Badge, Button, Card, IconButton, Tooltip, Checkbox, Input } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Globe from '@lucide/svelte/icons/globe';
	import Trash from '@lucide/svelte/icons/trash-2';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Layers from '@lucide/svelte/icons/layers';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Save from '@lucide/svelte/icons/save';
	import Wifi from '@lucide/svelte/icons/wifi';
	import X from '@lucide/svelte/icons/x';
	import { TRASH_DIRECTORY } from '$lib/adapters';
	import { teamWsUrl } from '$lib/adapters/team';
	import { normalizeCollabUrl, testCollabConnection } from '$lib/collab/probe';
	import type { Theme } from '$lib/state/theme.svelte';
	import EmptyTrashModal from './EmptyTrashModal.svelte';
	import RecentFoldersList from './RecentFoldersList.svelte';
	import TemplateEditor from './TemplateEditor.svelte';
	import TopBar from './TopBar.svelte';
	import { saveTemplate } from '$lib/services/template-writer';
	import type { Template } from '$lib/types/index';

	const stores = getStores();
	const open = $derived(stores.ui.settingsOpen);

	const themeOptions: ReadonlyArray<{ id: Theme; label: string; icon: typeof Sun }> = [
		{ id: 'light', label: t('settings.themeLight'), icon: Sun },
		{ id: 'dark', label: t('settings.themeDark'), icon: Moon },
		{ id: 'system', label: t('settings.themeSystem'), icon: Monitor }
	];

	import { i18n, type Locale } from '$lib/ui/i18n/store.svelte';
	const langOptions: ReadonlyArray<{ id: Locale; label: string }> = [
		{ id: 'en', label: t('settings.languageEn') },
		{ id: 'es', label: t('settings.languageEs') }
	];

	const localAdapter = $derived(stores.mode.localAdapter);
	const canClearCache = $derived(stores.mode.mode === 'remote');
	const teamMember = $derived(stores.mode.teamMember);
	const proxyWsUrl = $derived(teamMember ? teamWsUrl() : '');

	let trashCount = $state(0);
	let emptyTrashOpen = $state(false);
	let clearCacheBusy = $state(false);
	let clearCacheStatus = $state<{ kind: 'success' | 'error'; message: string } | null>(null);
	let editorOpen = $state(false);
	let editorTemplate = $state<Template | undefined>(undefined);

	// Collaboration settings state
	let collabEnabled = $state(false);
	let collabServerUrl = $state('');
	let collabDisplayName = $state('');
	let savedCollabEnabled = $state(false);
	let savedCollabServerUrl = $state('');
	let savedCollabDisplayName = $state('');
	let collabInitDone = $state(false);
	let collabSaving = $state(false);
	let collabSaveStatus = $state<{ kind: 'success' | 'error'; message: string } | null>(null);
	let collabTesting = $state(false);
	let collabTestStatus = $state<{
		kind: 'success' | 'warning' | 'error';
		message: string;
	} | null>(null);

	const collabDirty = $derived(
		collabEnabled !== savedCollabEnabled ||
			collabServerUrl.trim() !== savedCollabServerUrl ||
			collabDisplayName.trim() !== savedCollabDisplayName
	);

	async function readTrashCount(): Promise<void> {
		const adapter = stores.mode.localAdapter;
		if (!adapter) {
			trashCount = 0;
			return;
		}
		try {
			const entries = await adapter.listDirectory(TRASH_DIRECTORY);
			trashCount = entries.filter((e) => e.kind === 'file').length;
		} catch {
			trashCount = 0;
		}
	}

	$effect(() => {
		if (!open) return;
		void stores.mode.localAdapter;
		void readTrashCount();
	});

	$effect(() => {
		if (open && !collabInitDone && stores.config.config) {
			const c = stores.config.config.collaboration;
			const enabled = teamMember ? c?.enabled !== false : (c?.enabled ?? false);
			const serverUrl = teamMember ? c?.server_url?.trim() || proxyWsUrl : (c?.server_url ?? '');
			const displayName = localStorage.getItem('quill.md.collabName') ?? '';
			collabEnabled = enabled;
			collabServerUrl = serverUrl;
			collabDisplayName = displayName;
			savedCollabEnabled = enabled;
			savedCollabServerUrl = serverUrl.trim();
			savedCollabDisplayName = displayName.trim();
			collabSaveStatus = null;
			collabTestStatus = null;
			collabInitDone = true;
		} else if (!open) {
			collabInitDone = false;
		}
	});

	async function saveCollabSettings(): Promise<void> {
		if (!stores.config.config || stores.config.isReadOnly || collabSaving) return;

		collabSaveStatus = null;
		let normalizedUrl = collabServerUrl.trim();
		if (teamMember && collabEnabled && !normalizedUrl) {
			normalizedUrl = proxyWsUrl;
		}

		if (collabEnabled) {
			const norm = normalizeCollabUrl(normalizedUrl);
			if (!norm.ok) {
				collabSaveStatus = {
					kind: 'error',
					message:
						norm.reason === 'empty'
							? t('settings.collabUrlRequired')
							: t('settings.collabUrlInvalid')
				};
				return;
			}
			normalizedUrl = norm.url;
			collabServerUrl = normalizedUrl;
		} else if (normalizedUrl) {
			const norm = normalizeCollabUrl(normalizedUrl);
			if (norm.ok) {
				normalizedUrl = norm.url;
				collabServerUrl = normalizedUrl;
			}
		}

		collabSaving = true;
		try {
			const trimmedName = collabDisplayName.trim();
			localStorage.setItem('quill.md.collabName', trimmedName);
			collabDisplayName = trimmedName;

			await stores.config.save({
				...stores.config.config,
				collaboration: {
					enabled: collabEnabled,
					server_url: normalizedUrl
				}
			});

			let flushedRemote = false;
			if (stores.mode.mode === 'remote' && stores.mode.commitQueue.active) {
				await stores.mode.commitQueue.flushNow(
					'chore(quill.md): update collaboration settings [skip ci]'
				);
				flushedRemote = true;
			}

			savedCollabEnabled = collabEnabled;
			savedCollabServerUrl = normalizedUrl;
			savedCollabDisplayName = trimmedName;

			collabSaveStatus = {
				kind: 'success',
				message: flushedRemote
					? t('settings.collabSavedRemote', { branch: stores.mode.editBranch ?? 'quill-md' })
					: t('settings.collabSavedLocal')
			};
		} catch (cause) {
			collabSaveStatus = {
				kind: 'error',
				message: t('settings.collabSaveError', {
					msg: cause instanceof Error ? cause.message : String(cause)
				})
			};
		} finally {
			collabSaving = false;
		}
	}

	async function onTestCollabConnection(): Promise<void> {
		if (collabTesting) return;
		collabTestStatus = null;

		const rawTarget = teamMember ? proxyWsUrl : collabServerUrl;
		const norm = normalizeCollabUrl(rawTarget);
		if (!norm.ok) {
			collabTestStatus = {
				kind: 'error',
				message:
					norm.reason === 'empty' ? t('settings.collabUrlRequired') : t('settings.collabUrlInvalid')
			};
			return;
		}

		if (!teamMember) collabServerUrl = norm.url;
		collabTesting = true;
		try {
			const result = teamMember
				? await testCollabConnection(
						norm.url,
						undefined,
						5000,
						`team/${teamMember.project}/__probe__`
					)
				: await testCollabConnection(norm.url, readPat() ?? undefined);
			if (result.status === 'connected') {
				collabTestStatus = {
					kind: 'success',
					message: t('settings.collabTestSuccess', {
						url: result.url,
						ms: result.latencyMs
					})
				};
			} else if (result.status === 'auth_failed') {
				collabTestStatus = {
					kind: 'warning',
					message: t(
						teamMember ? 'settings.collabTestTeamAuthFailed' : 'settings.collabTestAuthFailed',
						{
							ms: result.latencyMs,
							reason: result.reason
						}
					)
				};
			} else {
				collabTestStatus = {
					kind: 'error',
					message: t('settings.collabTestUnreachable', {
						url: result.url,
						reason: result.reason
					})
				};
			}
		} finally {
			collabTesting = false;
		}
	}

	async function onSignOut(): Promise<void> {
		await stores.mode.signOut();
		stores.editor.close();
		stores.ui.closeSettings();
		await goto(resolve('/'));
	}

	$effect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === 'Escape') {
				e.preventDefault();
				stores.ui.closeSettings();
			}
		};
		window.addEventListener('keydown', onKey);

		const originalOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';

		return () => {
			window.removeEventListener('keydown', onKey);
			document.body.style.overflow = originalOverflow;
		};
	});

	function onEmptied(): void {
		trashCount = 0;
		void readTrashCount();
	}

	async function onClearCache(): Promise<void> {
		clearCacheBusy = true;
		clearCacheStatus = null;
		try {
			await stores.mode.clearRemoteCache();
			clearCacheStatus = {
				kind: 'success',
				message: 'Cache cleared. The next refresh will re-fetch the subtree.'
			};
		} catch (e) {
			clearCacheStatus = {
				kind: 'error',
				message: e instanceof Error ? e.message : String(e)
			};
		} finally {
			clearCacheBusy = false;
		}
	}

	async function onSaveTemplate(t: Template): Promise<void> {
		const adapter = stores.mode.localAdapter || stores.mode.remoteAdapter;
		if (!adapter) return;
		try {
			await saveTemplate(adapter, t, true);
			await stores.templates.load();
			editorOpen = false;
		} catch (e) {
			console.error('Failed to save template', e);
		}
	}
</script>

{#if open}
	<button
		type="button"
		class="fixed inset-0 z-40 cursor-default bg-black/40 backdrop-blur-sm transition-opacity duration-[var(--motion-base)]"
		aria-label={t('settings.backdropAria')}
		onclick={() => stores.ui.closeSettings()}
		data-testid="settings-backdrop"
	></button>

	<div
		class="fixed top-0 right-0 z-50 flex h-dvh w-[28rem] max-w-full flex-col overscroll-contain border-l-0 border-border bg-background shadow-[0_0_40px_rgba(0,0,0,0.1)] transition-transform duration-[var(--motion-base)] ease-[var(--ease-out)] sm:border-l"
		data-testid="settings-panel"
		role="dialog"
		aria-modal="true"
		aria-label={t('settings.title')}
	>
		<div
			class="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6 sm:py-4"
			data-testid="settings-header"
		>
			<h2 class="font-display text-xl font-semibold text-foreground">{t('settings.title')}</h2>
			<IconButton
				label={t('settings.closeAria')}
				onclick={() => stores.ui.closeSettings()}
				class="size-11 sm:size-9"
				data-testid="settings-close"
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</IconButton>
		</div>

		<div
			class="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
		>
			<section class="flex flex-col gap-2" data-testid="settings-theme">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('settings.themeHeading')}
				</h3>
				<div class="flex gap-2">
					{#each themeOptions as opt (opt.id)}
						{@const Icon = opt.icon}
						{@const active = stores.theme.preference === opt.id}
						<Button
							variant={active ? 'primary' : 'secondary'}
							size="sm"
							onclick={() => stores.theme.setTheme(opt.id)}
							class="min-h-11 flex-1 gap-1.5 px-2 sm:min-h-9 sm:px-4"
							data-testid="settings-theme-{opt.id}"
							aria-pressed={active}
						>
							<Icon class="h-4 w-4 shrink-0" aria-hidden="true" />
							<span>{opt.label}</span>
						</Button>
					{/each}
				</div>
				{#if stores.theme.preference === 'system'}
					<p class="text-xs opacity-60">
						{t('settings.themeSystemHint', {
							now: stores.theme.theme === 'dark' ? 'dark' : 'light'
						})}
					</p>
				{/if}
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-language">
				<h3
					class="flex items-center gap-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
				>
					<Globe class="inline-block h-3 w-3" />
					{t('settings.languageHeading')}
				</h3>
				<div class="flex gap-2">
					{#each langOptions as opt (opt.id)}
						{@const active = i18n.locale === opt.id}
						<Button
							variant={active ? 'primary' : 'secondary'}
							size="sm"
							onclick={() => (i18n.locale = opt.id)}
							class="min-h-11 flex-1 sm:min-h-9"
							data-testid="settings-lang-{opt.id}"
							aria-pressed={active}
						>
							<span>{opt.label}</span>
						</Button>
					{/each}
				</div>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-collab">
				<div class="flex items-center justify-between gap-2">
					<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
						{t('settings.collabHeading')}
					</h3>
					{#if collabDirty && !stores.config.isReadOnly}
						<Badge variant="warning">{t('settings.collabUnsavedHint')}</Badge>
					{/if}
				</div>
				<Card compact class="flex flex-col gap-4">
					<Checkbox
						label={t('settings.collabEnableToggle')}
						bind:checked={collabEnabled}
						onchange={() => {
							collabSaveStatus = null;
						}}
						disabled={stores.config.isReadOnly}
						class="min-h-11"
						data-testid="settings-collab-enable"
					/>
					{#if collabEnabled}
						<div class="flex flex-col gap-3">
							<div class="flex flex-col gap-1">
								<label for="collab-server-url" class="text-xs font-semibold text-foreground">
									{t('settings.collabServerUrl')}
								</label>
								<Input
									id="collab-server-url"
									bind:value={collabServerUrl}
									placeholder={t('settings.collabServerUrlPlaceholder')}
									disabled={stores.config.isReadOnly}
									class="min-h-11 text-base sm:text-sm"
									data-testid="settings-collab-server"
								/>
							</div>
							<div class="flex flex-col gap-1">
								<label for="collab-display-name" class="text-xs font-semibold text-foreground">
									{t('settings.collabDisplayName')}
								</label>
								<Input
									id="collab-display-name"
									bind:value={collabDisplayName}
									placeholder={t('settings.collabDisplayNamePlaceholder')}
									disabled={stores.config.isReadOnly}
									class="min-h-11 text-base sm:text-sm"
									data-testid="settings-collab-name"
								/>
							</div>
							<p class="text-xs leading-relaxed text-muted-foreground">
								{teamMember
									? t('settings.collabTeamProxyHint', { url: proxyWsUrl })
									: t('settings.collabAdvisoryText')}
							</p>
						</div>
					{/if}

					<div class="flex flex-wrap items-center gap-2">
						<Button
							variant="primary"
							size="sm"
							loading={collabSaving}
							disabled={stores.config.isReadOnly || !stores.config.config || collabSaving}
							onclick={saveCollabSettings}
							class="min-h-11 gap-1.5 sm:min-h-9"
							data-testid="settings-collab-save"
						>
							<Save class="h-3.5 w-3.5" aria-hidden="true" />
							<span>
								{collabSaving ? t('settings.collabSaving') : t('settings.collabSaveButton')}
							</span>
						</Button>

						{#if collabEnabled}
							<Button
								variant="secondary"
								size="sm"
								loading={collabTesting}
								disabled={(!teamMember && !collabServerUrl.trim()) || collabTesting}
								onclick={onTestCollabConnection}
								class="min-h-11 gap-1.5 sm:min-h-9"
								data-testid="settings-collab-test"
							>
								<Wifi class="h-3.5 w-3.5" aria-hidden="true" />
								<span>
									{collabTesting ? t('settings.collabTesting') : t('settings.collabTestButton')}
								</span>
							</Button>
						{/if}
					</div>

					{#if collabSaveStatus}
						<div data-testid="settings-collab-save-status">
							<Alert variant={collabSaveStatus.kind === 'success' ? 'success' : 'error'}>
								{collabSaveStatus.message}
							</Alert>
						</div>
					{/if}

					{#if collabTestStatus}
						<div data-testid="settings-collab-test-status">
							<Alert
								variant={collabTestStatus.kind === 'success'
									? 'success'
									: collabTestStatus.kind === 'warning'
										? 'warning'
										: 'error'}
							>
								{collabTestStatus.message}
							</Alert>
						</div>
					{/if}
				</Card>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-recent">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('settings.recentHeading')}
				</h3>
				<Card compact>
					<RecentFoldersList />
				</Card>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-templates">
				<div class="flex items-center justify-between gap-2">
					<h3
						class="flex items-center justify-between text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
					>
						<span>{t('settings.templatesHeading')}</span>
					</h3>
					<div class="flex items-center gap-2">
						<Button
							variant="secondary"
							size="sm"
							class="min-h-11 px-3 text-xs sm:h-8 sm:min-h-0 sm:px-2"
							onclick={() => {
								editorTemplate = undefined;
								editorOpen = true;
							}}
							disabled={(!localAdapter && !stores.mode.remoteAdapter) || stores.mode.isReadOnly}
						>
							{t('settings.newTemplate')}
						</Button>
					</div>
				</div>
				<div class="mt-2 flex flex-col gap-2">
					{#each stores.templates.templates as tmpl (tmpl.id)}
						<button
							type="button"
							class="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left shadow-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
							onclick={() => {
								editorTemplate = tmpl;
								editorOpen = true;
							}}
							disabled={stores.mode.isReadOnly}
						>
							<span class="h-3 w-3 shrink-0 rounded-full" style="background-color: {tmpl.color}"
							></span>
							<span class="truncate text-sm font-medium">{tmpl.name}</span>
						</button>
					{/each}
				</div>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-environments">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('environments.settingsHeading')}
				</h3>
				<Card compact class="flex flex-col gap-3">
					<p class="text-xs leading-relaxed text-muted-foreground">
						{t('environments.settingsDescription')}
					</p>
					<Button
						variant="secondary"
						size="sm"
						disabled={stores.mode.mode === 'home' || stores.mode.isReadOnly}
						onclick={() => {
							stores.ui.closeSettings();
							stores.ui.openEnvWizard?.();
						}}
						class="min-h-11 gap-1.5 sm:min-h-9"
						data-testid="settings-open-environments"
					>
						<Layers class="h-4 w-4" aria-hidden="true" />
						<span>{t('environments.settingsButton')}</span>
					</Button>
				</Card>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-deploy">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('deployProtection.settingsHeading')}
				</h3>
				<Card compact class="flex flex-col gap-3">
					<p class="text-xs leading-relaxed text-muted-foreground">
						{t('deployProtection.settingsDescription')}
					</p>
					<Button
						variant="secondary"
						size="sm"
						disabled={stores.mode.mode === 'home'}
						onclick={() => {
							stores.view.setView('deploy');
							stores.ui.closeSettings();
						}}
						class="min-h-11 gap-1.5 sm:min-h-9"
						data-testid="settings-open-deploy"
					>
						<ShieldCheck class="h-4 w-4" aria-hidden="true" />
						<span>{t('deployProtection.settingsOpenButton')}</span>
					</Button>
				</Card>
			</section>

			<section class="mt-6 flex flex-col gap-3 overflow-x-clip" data-testid="settings-commands">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('settings.commandsHeading')}
				</h3>
				<div class="flex flex-wrap gap-2">
					<Tooltip
						text={canClearCache
							? t('settings.clearCacheRemoteTooltip')
							: t('settings.clearCacheSignInTooltip')}
						position="top"
					>
						<Button
							variant="ghost"
							size="sm"
							disabled={!canClearCache || clearCacheBusy}
							onclick={onClearCache}
							class="min-h-11 gap-1.5 sm:min-h-9"
							data-testid="settings-clear-cache"
						>
							<RefreshCw
								class="h-4 w-4 {clearCacheBusy ? 'animate-spin' : ''}"
								aria-hidden="true"
							/>
							<span>
								{clearCacheBusy ? t('settings.clearCacheBusy') : t('settings.clearCache')}
							</span>
						</Button>
					</Tooltip>
					<Tooltip
						text={localAdapter
							? t('settings.emptyTrashLocalTooltip')
							: t('settings.emptyTrashSignInTooltip')}
						position="top"
					>
						<Button
							variant="ghost"
							size="sm"
							disabled={!localAdapter}
							onclick={() => (emptyTrashOpen = true)}
							class="min-h-11 gap-1.5 tabular-nums sm:min-h-9"
							data-testid="settings-empty-trash"
						>
							<Trash class="h-4 w-4" aria-hidden="true" />
							<span>{t('settings.emptyTrash', { n: trashCount })}</span>
						</Button>
					</Tooltip>
					{#if canClearCache}
						<Button
							variant="ghost"
							size="sm"
							class="min-h-11 cursor-pointer gap-1.5 text-error hover:bg-error/10 hover:text-error sm:min-h-9"
							onclick={onSignOut}
							data-testid="settings-signout"
						>
							<LogOut class="h-4 w-4" aria-hidden="true" />
							<span>{t('editToolbar.signOut')}</span>
						</Button>
					{/if}
				</div>
				{#if clearCacheStatus}
					<div
						role={clearCacheStatus.kind === 'error' ? 'alert' : 'status'}
						class="alert {clearCacheStatus.kind === 'error'
							? 'alert-error'
							: 'alert-success'} text-sm"
						data-testid="settings-clear-cache-status"
					>
						<span>{clearCacheStatus.message}</span>
					</div>
				{/if}
			</section>
		</div>
	</div>

	<EmptyTrashModal
		bind:open={emptyTrashOpen}
		adapter={localAdapter}
		count={trashCount}
		onclose={() => (emptyTrashOpen = false)}
		onemptied={onEmptied}
	/>
{/if}

{#if editorOpen}
	<div class="fixed inset-0 z-[100] flex h-dvh flex-col overscroll-contain bg-background">
		<TopBar mode="editor" onCancel={() => (editorOpen = false)} />

		<!-- Editor Body -->
		<div
			class="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8"
		>
			<TemplateEditor
				initialTemplate={editorTemplate}
				onsave={onSaveTemplate}
				oncancel={() => (editorOpen = false)}
			/>
		</div>
	</div>
{/if}
