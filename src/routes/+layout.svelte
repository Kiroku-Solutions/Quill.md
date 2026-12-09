<script lang="ts">
	// Must be the first import of the script block — guarantees
	// `globalThis.Buffer` is defined before `isomorphic-git`'s sub-modules
	// evaluate. See `src/lib/polyfills/buffer.ts` for the rationale and
	// `docs/audits/2026-06-23/architecture-audit.md:353` for the audit
	// finding this closes.
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { readSessionMeta } from '$lib/state/pat-storage';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { goto, onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AppShell from '$lib/components/AppShell.svelte';
	import SEO from '$lib/components/SEO.svelte';
	import type { ShellMode } from '$lib/components/TopBar.svelte';
	import {
		brandIssueId,
		createConfigStore,
		createEditorStore,
		createEnvironmentStore,
		createFilterStore,
		createIssuesStore,
		createModeStore,
		createStateContext,
		createTemplatesStore,
		createThemeStore,
		createUiStore,
		createViewStore,
		createTodoStore,
		setStores
	} from '$lib/state';
	import { handleStore, LocalFsAdapter } from '$lib/adapters';
	import type { WritableDirectoryAdapter } from '$lib/adapters/directory-adapter';

	let { children } = $props();
	let restoringTeam = $state(Boolean(readSessionMeta()?.teamProject));

	// Stores are instantiated per mount. The `modeStore` is constructed
	// first because every data store needs an adapter provider that
	// routes through the active mode. The `config` + `templates` stores
	// feed the `issues` store's validation context, and the `editor` store
	// sits on top of `issues`.
	const ctx = createStateContext(
		// The seed adapter is irrelevant — `modeStore.openLocalFolder`
		// replaces `ctx.adapter` once a folder handle is bound. We
		// supply a dummy `DirectoryAdapter` shim to satisfy the type.
		{
			readTextFile: () => Promise.reject(new Error('No folder bound')),
			listDirectory: () => Promise.reject(new Error('No folder bound')),
			writeTextFile: () => Promise.reject(new Error('No folder bound')),
			removeFile: () => Promise.reject(new Error('No folder bound')),
			moveFile: () => Promise.reject(new Error('No folder bound'))
		},
		new AbortController().signal
	);
	const mode = createModeStore(ctx, {
		handles: handleStore,
		createLocalAdapter: (handle) =>
			// `LocalFsAdapter`'s constructor is private; use the static
			// factory `LocalFsAdapter.fromHandle` (set up below) to keep
			// the pick-vs-bind seam visible at the call site.
			LocalFsAdapter.fromHandle(handle),
		// After every successful remote fetch (openRemote and
		// refreshRemote), refresh the data stores so the UI re-reads
		// from the freshly cloned subtree. The mode store itself
		// stays out of the business of driving other stores — the
		// layout owns the orchestration. The callback fires in
		// parallel; a slow reload does not block another. No PAT,
		// no file content is logged here — the stores only read.
		onRefreshSuccess: async () => {
			await Promise.all([config.load(), templates.load()]);
			await issues.load();
		}
	});
	// Adapter provider that resolves to the active adapter (local or
	// remote). Both Local Mode and Remote Mode now expose a writable
	// adapter (`LocalFsAdapter` and `RemoteWritableAdapter` respectively),
	// so the issues / config / templates stores read and write through
	// the same uniform contract. Remote writes land as commits on the
	// edit branch via the singleton commit queue. On the home screen
	// (no folder / no remote open) the provider returns `null` and the
	// data stores stay in their 'idle' status.
	const adapterProvider = (): WritableDirectoryAdapter | null => {
		return mode.localAdapter ?? mode.remoteAdapter ?? null;
	};
	const config = createConfigStore(
		adapterProvider,
		undefined,
		() => !mode.teamMember || (mode.teamMember.role === 'admin' && !mode.teamMember.issueRoot)
	);
	const environment = createEnvironmentStore(config);
	const templates = createTemplatesStore(adapterProvider);
	const issues = createIssuesStore(adapterProvider, { config, templates, environment });
	// Pass the mode store's commit queue so the editor's per-save
	// button bypasses the debounce in Remote Edit Mode (FR-16). The
	// queue is a singleton on the mode store — passing it here is just
	// an indirection, not a separate instance.
	const editor = createEditorStore({
		issues,
		config,
		templates,
		commitQueue: mode.commitQueue,
		activeTeam: () => mode.teamMember
	});
	const filter = createFilterStore();
	const view = createViewStore();
	const theme = createThemeStore();
	const ui = createUiStore();
	const todo = createTodoStore();

	setStores({
		mode,
		config,
		environment,
		templates,
		issues,
		editor,
		filter,
		view,
		theme,
		ui,
		todo
	});

	// Reload issues whenever the user switches the active environment.
	let lastLoadedEnvDir = '';
	$effect(() => {
		const activeDir = environment.activeIssuesDir;
		const hasAdapter = Boolean(mode.localAdapter ?? mode.remoteAdapter);
		if (!hasAdapter) {
			lastLoadedEnvDir = '';
			return;
		}
		if (lastLoadedEnvDir !== '' && lastLoadedEnvDir !== activeDir) {
			const pendingIssueId = environment.consumePendingIssueId();
			editor.close();
			void issues.load().then(() => {
				if (pendingIssueId && issues.byId.has(pendingIssueId)) {
					void editor.open(brandIssueId(pendingIssueId));
				}
			});
		}
		lastLoadedEnvDir = activeDir;
	});

	// The wizard route has its own standalone layout; the chrome that
	// wraps every other page reads the current pathname and forwards a
	// `ShellMode` to AppShell. The store's `mode.mode` only distinguishes
	// home / local / remote; wizard detection is URL-based.
	const currentMode = $derived<ShellMode>(
		$page.url.pathname.startsWith('/wizard')
			? 'wizard'
			: $page.url.pathname === '/'
				? 'home'
				: mode.mode
	);

	// Synchronize the HTML class with the theme store continuously.
	// This ensures changes from the Settings panel instantly apply.
	$effect(() => {
		if (typeof document !== 'undefined') {
			document.documentElement.classList.toggle('dark', theme.theme === 'dark');
		}
	});

	// Bootstrap the mode + theme on mount. `mode.bootstrap()` restores the
	// last folder handle from IndexedDB; `theme` reads localStorage.
	// Both are no-ops on the server / in tests.
	onMount(async () => {
		// The no-flash theme class is set by the inline script in
		// `app.html` before the first paint. The line below is a
		// safety net for the rare case where the inline script
		// throws (private mode with a locked-down `localStorage`,
		// for example); idempotent with the inline script.
		document.documentElement.classList.toggle('dark', theme.theme === 'dark');
		try {
			await mode.bootstrap();
			if (mode.localAdapter) {
				await Promise.all([config.load(), templates.load()]);
				await issues.load();

				if (config.config === null && !$page.url.pathname.startsWith('/wizard')) {
					await goto(resolve('/wizard'));
				}
			} else if (mode.remoteAdapter && !mode.teamMember) {
				await Promise.all([config.load(), templates.load()]);
				await issues.load();

				if (config.config === null && !$page.url.pathname.startsWith('/wizard')) {
					if (!mode.isReadOnly) {
						await goto(resolve('/wizard'));
					}
				}
			}
		} catch (cause) {
			console.error('[quill-md] bootstrap failed:', cause);
		} finally {
			restoringTeam = false;
		}
	});

	onNavigate((navigation) => {
		if (
			!document.startViewTransition ||
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		)
			return;

		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<SEO />

<AppShell mode={currentMode}>
	{#if !restoringTeam}{@render children()}{/if}
</AppShell>
