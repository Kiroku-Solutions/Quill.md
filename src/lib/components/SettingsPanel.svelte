<!--
	SettingsPanel.svelte — hero Settings surface (sub-phase 6H, ERS §4.1.5).

	Slide-in side drawer from the right edge. ESC and × close. Re-uses the
	6D `<RecentFoldersList />` for the forget affordance and the
	6E `<EmptyTrashModal />` for the empty-trash command. The CORS proxy
	field is `readonly`; the writer is a follow-up.
-->
<script lang="ts">
	import { getStores } from '$lib/state';
	import { Button, Card, IconButton, Tooltip, Checkbox, Input } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Globe from '@lucide/svelte/icons/globe';
	import Trash from '@lucide/svelte/icons/trash-2';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import X from '@lucide/svelte/icons/x';
	import { TRASH_DIRECTORY } from '$lib/adapters';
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
	let collabInitDone = $state(false);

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
			collabEnabled = c?.enabled ?? false;
			collabServerUrl = c?.server_url ?? '';
			collabDisplayName = localStorage.getItem('quill.md.collabName') ?? '';
			collabInitDone = true;
		} else if (!open) {
			collabInitDone = false;
		}
	});

	async function saveCollabSettings(): Promise<void> {
		if (!stores.config.config || stores.config.isReadOnly) return;

		let normalizedUrl = collabServerUrl.trim();
		if (normalizedUrl) {
			// nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket
			const isWs = normalizedUrl.startsWith('ws://');
			const isWss = normalizedUrl.startsWith('wss://');

			if (!isWs && !isWss) {
				if (normalizedUrl.startsWith('http://')) {
					// nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket
					normalizedUrl = normalizedUrl.replace('http://', 'ws://');
				} else if (normalizedUrl.startsWith('https://')) {
					normalizedUrl = normalizedUrl.replace('https://', 'wss://');
				} else {
					normalizedUrl = 'wss://' + normalizedUrl;
				}
			}

			// Security Mitigation: Force WSS for public domains (avoid Cloudflare cleartext vulnerability)
			// nosemgrep: javascript.lang.security.detect-insecure-websocket.detect-insecure-websocket
			if (normalizedUrl.startsWith('ws://')) {
				try {
					const urlObj = new URL(normalizedUrl);
					const isLocal =
						urlObj.hostname === 'localhost' ||
						urlObj.hostname === '127.0.0.1' ||
						urlObj.hostname === '::1';

					if (!isLocal) {
						// Upgrade to wss:// for public domains
						normalizedUrl = normalizedUrl.replace('ws:', 'wss:');
					}
				} catch {
					// Invalid URL, let it pass to be handled by the connection logic later
				}
			}

			collabServerUrl = normalizedUrl;
		}

		await stores.config.save({
			...stores.config.config,
			collaboration: {
				enabled: collabEnabled,
				server_url: collabServerUrl
			}
		});
	}

	function saveLocalDisplayName(): void {
		localStorage.setItem('quill.md.collabName', collabDisplayName);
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
		class="fixed inset-y-0 right-0 z-50 flex w-[28rem] max-w-full flex-col border-l border-border bg-background shadow-[0_0_40px_rgba(0,0,0,0.1)] transition-transform duration-[var(--motion-base)] ease-[var(--ease-out)]"
		data-testid="settings-panel"
		role="dialog"
		aria-modal="true"
		aria-label={t('settings.title')}
	>
		<div
			class="flex items-center justify-between gap-3 border-b border-border px-6 py-4"
			data-testid="settings-header"
		>
			<h2 class="font-display text-xl font-semibold text-foreground">{t('settings.title')}</h2>
			<IconButton
				label={t('settings.closeAria')}
				onclick={() => stores.ui.closeSettings()}
				data-testid="settings-close"
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</IconButton>
		</div>

		<div class="flex-1 overflow-y-auto px-4 py-4">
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
							class="flex-1"
							data-testid="settings-theme-{opt.id}"
							aria-pressed={active}
						>
							<Icon class="h-4 w-4" aria-hidden="true" />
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
							class="flex-1"
							data-testid="settings-lang-{opt.id}"
							aria-pressed={active}
						>
							<span>{opt.label}</span>
						</Button>
					{/each}
				</div>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-collab">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('settings.collabHeading')}
				</h3>
				<Card class="flex flex-col gap-4 p-4">
					<Checkbox
						label={t('settings.collabEnableToggle')}
						bind:checked={collabEnabled}
						onchange={saveCollabSettings}
						disabled={stores.config.isReadOnly}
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
									onblur={saveCollabSettings}
									placeholder={t('settings.collabServerUrlPlaceholder')}
									disabled={stores.config.isReadOnly}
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
									onblur={saveLocalDisplayName}
									placeholder={t('settings.collabDisplayNamePlaceholder')}
									disabled={stores.config.isReadOnly}
									data-testid="settings-collab-name"
								/>
							</div>
							<p class="text-[11px] leading-relaxed text-muted-foreground opacity-80">
								{t('settings.collabAdvisoryText')}
							</p>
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
				<div class="flex items-center justify-between">
					<h3
						class="flex items-center justify-between text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
					>
						<span>{t('settings.templatesHeading')}</span>
					</h3>
					<div class="flex items-center gap-2">
						<Button
							variant="secondary"
							size="sm"
							class="h-6 px-2 text-xs"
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
							class="flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left shadow-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
							onclick={() => {
								editorTemplate = tmpl;
								editorOpen = true;
							}}
							disabled={stores.mode.isReadOnly}
						>
							<span class="h-3 w-3 shrink-0 rounded-full" style="background-color: {tmpl.color}"
							></span>
							<span class="text-sm font-medium">{tmpl.name}</span>
						</button>
					{/each}
				</div>
			</section>

			<section class="mt-6 flex flex-col gap-2" data-testid="settings-deploy">
				<h3 class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
					{t('deployProtection.settingsHeading')}
				</h3>
				<Card class="flex flex-col gap-3 p-4">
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
						data-testid="settings-open-deploy"
					>
						<ShieldCheck class="h-4 w-4" aria-hidden="true" />
						<span>{t('deployProtection.settingsOpenButton')}</span>
					</Button>
				</Card>
			</section>

			<section class="mt-6 flex flex-col gap-3" data-testid="settings-commands">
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
							data-testid="settings-empty-trash"
						>
							<Trash class="h-4 w-4" aria-hidden="true" />
							<span>{t('settings.emptyTrash', { n: trashCount })}</span>
						</Button>
					</Tooltip>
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
	<div class="fixed inset-0 z-[100] flex flex-col bg-background">
		<TopBar mode="editor" onCancel={() => (editorOpen = false)} />

		<!-- Editor Body -->
		<div class="flex-1 overflow-y-auto p-4 sm:p-8">
			<TemplateEditor
				initialTemplate={editorTemplate}
				onsave={onSaveTemplate}
				oncancel={() => (editorOpen = false)}
			/>
		</div>
	</div>
{/if}
