/**
 * AppShell + chrome — three-region layout structure (sub-phase 6C).
 *
 * Verifies the layout shell:
 *   - TopBar is rendered for every mode.
 *   - Main canvas is rendered for every mode.
 *   - LeftRail is rendered ONLY for `local` and `remote`.
 *   - The mode badge in the TopBar reflects the `mode` prop.
 *   - The integrity warning count badge appears in the LeftRail when
 *     integrity warnings exist.
 *   - The IntegrityWarningBanner appears in the canvas when warnings
 *     exist and is hidden otherwise.
 *   - The active folder name appears in the TopBar indicator.
 *
 * Vitest project: `client` (Playwright Chromium).
 *
 * ## Why we mock `$lib/state`
 *
 * The production components (`TopBar`, `LeftRail`,
 * `IntegrityWarningBanner`, `ProxyWarningBanner`, `ThemeToggle`)
 * import `getStores()` from `$lib/state`. The barrel re-exports every
 * factory — including `createModeStore`, which transitively pulls in
 * `isomorphic-git` via `fetchSubtree`. Chromium's bundler cannot
 * ESM-rewrite isomorphic-git's `async-lock` CJS interop, so the real
 * barrel blows up the test (the same constraint that excludes
 * `tests/adapters/remote-git.test.ts` from the `client` project).
 *
 * The mock replaces the `$lib/state` module with a side-effect-free
 * stub: `setStores` records the graph in a module-level binding (not
 * Svelte context — calling `setContext` from outside a component
 * throws `lifecycle_outside_component`), `getStores` returns it. The
 * components under test do not notice the difference — they still go
 * through `getStores()` and the stub satisfies the public surface.
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import AppShell from '../../src/lib/components/AppShell.svelte';
import EditToolbar from '../../src/lib/components/EditToolbar.svelte';
import type { ShellMode } from '../../src/lib/components/TopBar.svelte';
import type { StoreGraph } from '../../src/lib/state/context.ts';
import { createViewStore } from '../../src/lib/state/view.svelte.ts';
import '../../src/routes/layout.css';

// ─── Module-level stub binding ────────────────────────────────────────────
//
// We keep the active stub in a module-level `let` instead of Svelte
// context. `setContext` is illegal outside a component initialization,
// but the components themselves only call `getStores()` from inside
// their own init, so the read path is fine. The write path lives in
// the test (outside any component), so a plain module binding is the
// right shape.

let activeStub: StoreGraph | null = null;

vi.mock('$lib/state', () => ({
	getStores: () => {
		if (!activeStub) {
			throw new Error('Mock: setStoresStub() was not called before this component tree.');
		}
		return activeStub;
	},
	setStores: (stores: StoreGraph) => {
		activeStub = stores;
		return stores;
	}
}));

// Mock `$lib/adapters` so the SettingsPanel → RecentFoldersList chain
// (mounted transitively by the TopBar since sub-phase 6H) does not pull
// the real `remote-git.ts` adapter into the Chromium bundle — that
// path goes through `isomorphic-git` → `async-lock` (CJS) which Vite's
// ESM rewriter cannot interop cleanly. A side-effect-free stub keeps
// the test isolated from the filesystem / IndexedDB / network.
vi.mock('$lib/adapters', () => ({
	TRASH_DIRECTORY: '.quill.md/.trash',
	emptyTrash: () => Promise.resolve(0),
	moveToTrash: () => Promise.resolve('.quill.md/.trash/test'),
	handleStore: {
		removeRecent: () => Promise.resolve()
	}
}));

// ─── Stub builder ─────────────────────────────────────────────────────────
//
// Each test calls `buildStub({ integrityCount })` (optionally with
// `activeHandleName`) to produce a fresh graph. The stub satisfies the
// minimal `StoreGraph` contract that AppShell, TopBar, LeftRail, and
// IntegrityWarningBanner actually read at runtime.

function buildStub(opts: {
	integrityCount: number;
	activeHandleName?: string;
	view?: StoreGraph['view']['view'];
	mobileNavOpen?: boolean;
	isReadOnly?: boolean;
	remoteUrl?: string | null;
	environment?: StoreGraph['environment'];
}): StoreGraph {
	const integrityWarnings = Array.from({ length: opts.integrityCount }, (_, i) => ({
		issue: { id: i + 1, integrityWarning: true }
	}));

	return {
		todo: {} as unknown as StoreGraph['todo'],
		...(opts.environment ? { environment: opts.environment } : {}),
		mode: {
			isReadOnly: opts.isReadOnly ?? false,
			branchCreated: false,
			dismissBranchCreated: () => {},
			lastActiveFolder: null,
			mode: 'home',
			activeHandle:
				opts.activeHandleName !== undefined
					? ({ name: opts.activeHandleName } as unknown as FileSystemDirectoryHandle)
					: null,
			recentHandles: [],
			hasRemoteCredentials: false,
			remoteUrl: (opts.remoteUrl ?? null) as StoreGraph['mode']['remoteUrl'],
			proxyWarning: null,
			editBranch: null,
			providerId: null,
			parentSha: null,
			lastFetchedAt: null,
			localAdapter: null,
			remoteAdapter: null,
			commitQueue: {
				depth: 0,
				lastFlushAt: null,
				lastError: null,
				flushing: false,
				active: false,
				start: () => undefined,
				setSession: () => undefined,
				stop: () => undefined,
				enqueue: () => undefined,
				flushNow: () => Promise.resolve(),
				clear: () => undefined,
				conflicts: [],
				lastAutoRebaseAt: null,
				resolveConflict: async () => {},
				resolveAllConflicts: async () => {},
				pendingSnapshot: () => []
			},
			bootstrap: () => Promise.resolve(),
			openLocalFolder: () => Promise.resolve(),
			switchFolder: () => Promise.resolve(null),
			openRemote: () => Promise.resolve(),
			refreshRemote: () => Promise.resolve(),
			clearRemoteCache: () => Promise.resolve(),
			signOut: () => Promise.resolve()
		},
		config: {
			config: null,
			status: 'idle',
			error: null,
			isReadOnly: false,
			load: () => Promise.resolve(),
			refresh: () => Promise.resolve(),
			save: () => Promise.resolve()
		},
		templates: {
			templates: [],
			byType: new Map(),
			status: 'idle',
			error: null,
			load: () => Promise.resolve(),
			reload: () => Promise.resolve()
		},
		issues: {
			get issues() {
				return [];
			},
			dirty: new Set(),
			pendingSaves: new Map(),
			errors: new Map(),
			byId: new Map(),
			byStatus: new Map(),
			get integrityWarnings() {
				return integrityWarnings as never;
			},
			status: 'idle',
			error: null,
			load: () => Promise.resolve(),
			create: () => Promise.resolve(1 as never),
			importIssue: () => Promise.resolve(1 as never),
			update: () => {},
			save: () => Promise.resolve(),
			discard: async () => {},
			remove: () => Promise.resolve(),
			validate: () => []
		},
		editor: {
			connectionState: 'disconnected',
			remoteUnsavedEdits: false,
			collabPresence: null,
			activeId: null,
			draft: null,
			isDirty: false,
			integrityWarning: false,
			errors: [],
			open: async () => {},
			close: () => {},
			patchField: () => {},
			patchSection: () => {},
			save: () => Promise.resolve(),
			discard: async () => {},
			ydoc: null,
			awareness: null,
			getSectionYText: () => undefined
		},
		filter: {
			filter: { q: undefined, status: undefined, type: undefined },
			set: () => {},
			clear: () => {},
			serialize: () => new URLSearchParams(),
			parse: () => {}
		},
		view: {
			view: opts.view ?? 'list',
			setView: () => {}
		},
		theme: {
			preference: 'light',
			theme: 'light',
			setTheme: () => {},
			toggle: () => {}
		},
		ui: {
			settingsOpen: false,
			mobileNavOpen: opts.mobileNavOpen ?? false,
			openMobileNav: () => {},
			closeMobileNav: () => {},
			toggleMobileNav: () => {},
			openSettings: () => {},
			closeSettings: () => {},
			toggleSettings: () => {},
			editorOpen: false,
			openEditor: () => {},
			closeEditor: () => {},
			toggleEditor: () => {},
			sidebarCollapsed: false,
			toggleSidebarCollapsed: () => {},
			exportOpen: false,
			exportPayload: null,
			openExport: () => {},
			closeExport: () => {}
		}
	};
}

function renderShell(mode: ShellMode, opts: { integrityCount?: number } = {}): void {
	activeStub = buildStub({ integrityCount: opts.integrityCount ?? 0 });
	render(AppShell, { mode });
}

describe('AppShell — three-region layout', () => {
	beforeEach(() => {
		activeStub = null;
	});

	it('renders the TopBar and main canvas for the home mode', async () => {
		renderShell('home');

		await expect.element(page.getByTestId('topbar')).toBeInTheDocument();
		await expect.element(page.getByTestId('main-canvas')).toBeInTheDocument();
		expect(page.getByTestId('leftrail').elements()).toHaveLength(0);
	});

	it('renders the TopBar and main canvas for the wizard mode', async () => {
		renderShell('wizard');

		await expect.element(page.getByTestId('topbar')).toBeInTheDocument();
		await expect.element(page.getByTestId('main-canvas')).toBeInTheDocument();
		expect(page.getByTestId('leftrail').elements()).toHaveLength(0);
	});

	it('renders the LeftRail for local mode', async () => {
		renderShell('local');

		await expect.element(page.getByTestId('topbar')).toBeInTheDocument();
		await expect.element(page.getByTestId('main-canvas')).toBeInTheDocument();
		await expect.element(page.getByTestId('leftrail')).toBeInTheDocument();
	});

	it('renders the LeftRail for remote mode', async () => {
		renderShell('remote');

		await expect.element(page.getByTestId('topbar')).toBeInTheDocument();
		await expect.element(page.getByTestId('main-canvas')).toBeInTheDocument();
		await expect.element(page.getByTestId('leftrail')).toBeInTheDocument();
	});

	it('keeps the closed drawer out of focus in secondary views on narrow screens', async () => {
		await page.viewport(320, 720);
		activeStub = buildStub({ integrityCount: 0, view: 'wiki' });
		render(AppShell, { mode: 'remote' });
		expect(page.getByTestId('leftrail').element().hasAttribute('inert')).toBe(true);
		await expect.element(page.getByRole('button', { name: 'Toggle mobile menu' })).toBeVisible();
		await page.viewport(1440, 900);
	});

	it.each([320, 390, 768, 1440])(
		'keeps navigation geometry stable across all views at %i px',
		async (width) => {
			await page.viewport(width, 900);
			const stub = buildStub({ integrityCount: 0, mobileNavOpen: width < 768 });
			const viewStore = createViewStore();
			viewStore.setView('kanban');
			activeStub = {
				...stub,
				view: viewStore,
				templates: {
					...stub.templates,
					templates: [
						{
							id: 'bug',
							name: 'A category with a deliberately long name',
							icon: 'bug',
							color: '#ef4444',
							default_status: 'open',
							fields: [],
							sections: []
						}
					]
				}
			};
			render(AppShell, { mode: 'remote' });
			const rail = page.getByTestId('leftrail');
			const categories = rail.getByText('Categories', { exact: true });
			const measure = () => {
				const element = rail.element();
				const bounds = element.getBoundingClientRect();
				return {
					width: bounds.width,
					entries: Array.from(
						element.querySelectorAll('button[aria-current], button.rail-entry')
					).map((button) => {
						const rect = button.getBoundingClientRect();
						const style = getComputedStyle(button);
						return [
							rect.x - bounds.x,
							rect.y - bounds.y,
							rect.width,
							rect.height,
							style.fontFamily,
							style.fontSize,
							style.fontWeight
						];
					}),
					categoriesY: categories.element().getBoundingClientRect().y - bounds.y
				};
			};
			const baseline = measure();
			expect(baseline.width).toBe(212);
			for (const name of [
				'List',
				'Kanban',
				'Gantt',
				'Graph',
				'Backlog',
				'Sprint Planner',
				'Wiki',
				'ADRs',
				'To-Do List'
			]) {
				await rail.getByRole('button', { name, exact: true }).click();
				await expect
					.element(rail.getByRole('button', { name, exact: true }))
					.toHaveAttribute('aria-current', 'page');
				expect(measure()).toEqual(baseline);
			}
			await rail.screenshot({ path: `audits/sidebar-${width}.png` });
			localStorage.removeItem('quill.md.view');
			await page.viewport(1440, 900);
		}
	);

	it('makes the narrow drawer modal and focuses its close control in planning views', async () => {
		await page.viewport(390, 844);
		activeStub = buildStub({ integrityCount: 0, view: 'sprint', mobileNavOpen: true });
		render(AppShell, { mode: 'local' });
		const drawer = page.getByRole('dialog', { name: 'Navigation' });
		const close = drawer.getByRole('button', { name: 'Close', exact: true });
		await expect.poll(() => document.activeElement).toBe(close.element());
		expect(page.getByTestId('main-canvas').element().hasAttribute('inert')).toBe(true);
		await page.viewport(1440, 900);
	});

	it('shows the Local mode badge in the TopBar for local mode', async () => {
		renderShell('local');

		const topbar = page.getByTestId('topbar');
		await expect.element(topbar.getByText('Local')).toBeInTheDocument();
	});

	it('shows the Remote mode badge in the TopBar for remote mode', async () => {
		renderShell('remote');

		const topbar = page.getByTestId('topbar');
		// The "Remote" text appears in two places (the mode badge and the
		// project-name indicator). Use an exact match on the badge to
		// disambiguate.
		await expect.element(topbar.getByText('Remote', { exact: true })).toBeInTheDocument();
	});

	it('shows the Setup badge in the TopBar for wizard mode', async () => {
		renderShell('wizard');

		const topbar = page.getByTestId('topbar');
		await expect.element(topbar.getByText('Setup')).toBeInTheDocument();
	});

	it('shows the Home badge in the TopBar for home mode', async () => {
		renderShell('home');

		const topbar = page.getByTestId('topbar');
		await expect.element(topbar.getByText('Home')).toBeInTheDocument();
	});

	it('shows the integrity warning badge in the LeftRail when warnings exist', async () => {
		renderShell('local', { integrityCount: 3 });

		const leftrail = page.getByTestId('leftrail');
		await expect.element(leftrail.getByText(/3\s+integrity warnings/i)).toBeInTheDocument();
	});

	it('hides the integrity warning badge when there are no warnings', async () => {
		renderShell('local', { integrityCount: 0 });

		const leftrail = page.getByTestId('leftrail');
		expect(leftrail.getByText(/integrity warnings?/i).elements()).toHaveLength(0);
	});

	it('mounts the IntegrityWarningBanner in the canvas when warnings exist', async () => {
		renderShell('local', { integrityCount: 2 });

		await expect.element(page.getByTestId('integrity-warning-banner')).toBeInTheDocument();
	});

	it('hides the IntegrityWarningBanner when there are no warnings', async () => {
		renderShell('local', { integrityCount: 0 });

		expect(page.getByTestId('integrity-warning-banner').elements()).toHaveLength(0);
	});

	it('shows the active folder name in the TopBar for local mode', async () => {
		activeStub = buildStub({ integrityCount: 0, activeHandleName: 'acme-projects' });
		render(AppShell, { mode: 'local' });

		const topbar = page.getByTestId('topbar');
		await expect.element(topbar.getByText('acme-projects')).toBeInTheDocument();
	});

	it.each([
		[360, 800],
		[390, 844]
	])(
		'keeps TopBar overflow-free and environment menu inside viewport at %ix%i',
		async (width, height) => {
			await page.viewport(width, height);
			try {
				const environments = [
					{
						id: 'prod',
						name: 'Production EU',
						path: 'prod',
						sync_policy: 'linked_only' as const,
						color: '#2563eb'
					},
					{
						id: 'staging',
						name: 'Staging',
						path: 'staging',
						sync_policy: 'metadata' as const,
						color: '#16a34a'
					}
				];
				activeStub = buildStub({
					integrityCount: 0,
					isReadOnly: true,
					remoteUrl: 'https://github.com/acme/enterprise-quill-workspace',
					environment: {
						enabled: true,
						environments,
						activeEnvId: 'prod',
						activeEnv: environments[0],
						activeIssuesDir: '.quill.md/envs/prod/issues',
						setActiveEnv: () => {},
						consumePendingIssueId: () => null
					}
				});
				render(AppShell, { mode: 'remote' });

				const topbarEl = page.getByTestId('topbar').element();
				expect(topbarEl.scrollWidth).toBeLessThanOrEqual(topbarEl.clientWidth);

				const projectName = page.getByTestId('topbar-project-name');
				await expect.element(projectName).toBeVisible();
				expect(projectName.element().getBoundingClientRect().width).toBeGreaterThan(0);

				await page.getByTestId('environment-switcher-trigger').click();
				const menu = page.getByTestId('environment-switcher-menu');
				await expect.element(menu).toBeVisible();
				const menuRect = menu.element().getBoundingClientRect();
				expect(menuRect.left).toBeGreaterThanOrEqual(0);
				expect(menuRect.right).toBeLessThanOrEqual(width);
			} finally {
				await page.viewport(1440, 900);
			}
		}
	);

	it('keeps TopBar touch targets at least 44x44px on mobile (360px)', async () => {
		await page.viewport(360, 800);
		try {
			activeStub = buildStub({
				integrityCount: 0,
				activeHandleName: 'acme-projects',
				environment: {
					enabled: false,
					environments: [],
					activeEnvId: null,
					activeEnv: null,
					activeIssuesDir: '.quill.md/issues',
					setActiveEnv: () => {},
					consumePendingIssueId: () => null
				}
			});
			render(AppShell, { mode: 'local' });

			const topbarEl = page.getByTestId('topbar').element();
			expect(topbarEl.scrollWidth).toBeLessThanOrEqual(topbarEl.clientWidth);

			const hamburgerRect = page
				.getByRole('button', { name: 'Toggle mobile menu' })
				.element()
				.getBoundingClientRect();
			const themeRect = page
				.getByRole('button', { name: /dark/i })
				.element()
				.getBoundingClientRect();
			const settingsRect = page.getByTestId('topbar-settings').element().getBoundingClientRect();

			expect(hamburgerRect.width).toBeGreaterThanOrEqual(44);
			expect(hamburgerRect.height).toBeGreaterThanOrEqual(44);
			expect(themeRect.width).toBeGreaterThanOrEqual(44);
			expect(themeRect.height).toBeGreaterThanOrEqual(44);
			expect(settingsRect.width).toBeGreaterThanOrEqual(44);
			expect(settingsRect.height).toBeGreaterThanOrEqual(44);
		} finally {
			await page.viewport(1440, 900);
		}
	});

	it.each(['graph', 'backlog'] as const)(
		'places EditToolbar flush below TopBar with zero gap and full remaining canvas height in %s view at 390x844',
		async (view) => {
			await page.viewport(390, 844);
			try {
				activeStub = buildStub({
					integrityCount: 0,
					view,
					activeHandleName: 'acme-projects'
				});
				render(AppShell, { mode: 'local' });

				const mainCanvas = page.getByTestId('main-canvas').element();
				const pageWrapper = document.createElement('div');
				pageWrapper.className = 'flex h-full min-h-0 flex-col';
				mainCanvas.appendChild(pageWrapper);

				render(EditToolbar, { target: pageWrapper });

				const contentCanvas = document.createElement('div');
				contentCanvas.className = 'min-h-0 flex-1 overflow-y-auto';
				contentCanvas.dataset.testid = 'content-canvas';
				pageWrapper.appendChild(contentCanvas);

				const topbarRect = page.getByTestId('topbar').element().getBoundingClientRect();
				const toolbarRect = page.getByTestId('edit-toolbar').element().getBoundingClientRect();
				const canvasRect = contentCanvas.getBoundingClientRect();

				expect(Math.abs(toolbarRect.top - topbarRect.bottom)).toBeLessThanOrEqual(1);
				expect(Math.abs(canvasRect.top - toolbarRect.bottom)).toBeLessThanOrEqual(1);
				expect(canvasRect.height).toBeGreaterThan(0);
				expect(Math.abs(canvasRect.bottom - 844)).toBeLessThanOrEqual(1);
			} finally {
				await page.viewport(1440, 900);
			}
		}
	);
});
