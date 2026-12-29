import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import axe from 'axe-core';
import SettingsPanel from '../../src/lib/components/SettingsPanel.svelte';
import EmptyTrashModal from '../../src/lib/components/EmptyTrashModal.svelte';
import TemplateEditor from '../../src/lib/components/TemplateEditor.svelte';
import type { Config, Template } from '../../src/lib/types';
import type { DirectoryAdapter, HandleRecord } from '../../src/lib/adapters';
import type { StoreGraph } from '../../src/lib/state/context';
import { i18n } from '../../src/lib/ui/i18n/store.svelte';
import '../../src/routes/layout.css';

let activeStub: StoreGraph | null = null;

vi.mock('$lib/state', () => ({
	getStores: () => {
		if (!activeStub) {
			throw new Error('Mock: activeStub was not initialized before render.');
		}
		return activeStub;
	},
	setStores: (stores: StoreGraph) => {
		activeStub = stores;
		return stores;
	}
}));

vi.mock('$lib/adapters', () => ({
	TRASH_DIRECTORY: '.quill.md/.trash',
	emptyTrash: () => Promise.resolve(3),
	moveToTrash: () => Promise.resolve('.quill.md/.trash/test'),
	handleStore: {
		removeRecent: () => Promise.resolve()
	}
}));

const MOCK_ADAPTER = {
	listDirectory: () => Promise.resolve([]),
	readTextFile: () => Promise.resolve(''),
	writeTextFile: () => Promise.resolve(),
	removeFile: () => Promise.resolve(),
	moveFile: () => Promise.resolve()
} as unknown as DirectoryAdapter;

const SAMPLE_TEMPLATES: Template[] = [
	{
		id: 'task',
		name: 'VeryLongMobileTemplateNameWithoutSpacesForOverflowVerification',
		icon: 'check-square',
		color: '#0ea5e9',
		default_status: 'open',
		fields: [
			{
				id: 1,
				key: 'priority',
				name: 'Priority',
				type: 'select',
				obligatory: true,
				options: ['High', 'Medium', 'Low']
			},
			{
				id: 2,
				key: 'links',
				name: 'Related items',
				type: 'relations',
				obligatory: false,
				allowed_targets: {
					task: ['blocks', 'relates_to']
				}
			}
		],
		sections: [
			{ id: 1, key: 'description', name: 'Description', obligatory: true, default: '' },
			{ id: 2, key: 'notes', name: 'Implementation Notes', obligatory: false, default: '' }
		]
	},
	{
		id: 'bug',
		name: 'Bug Report',
		icon: 'bug',
		color: '#e74c3c',
		default_status: 'open',
		fields: [],
		sections: []
	}
];

function makeHandle(id: string, name: string): HandleRecord {
	return {
		id: id as 'recent-1',
		handle: {} as unknown as FileSystemDirectoryHandle,
		name,
		addedAt: Date.now() - 5 * 60 * 1000
	};
}

function buildStub(): StoreGraph {
	const config: Config = {
		product_goal: '',
		definition_of_done: [],
		statuses: [],
		default_status: 'open',
		labels: [],
		users: [],
		kanban: { columns: [] },
		gantt: { group_by: 'issue_type', default_view: 'week' },
		remote: { cors_proxy: '' },
		collaboration: {
			enabled: true,
			server_url: 'wss://collab.example.com/ws'
		}
	};

	return {
		todo: {} as unknown as StoreGraph['todo'],
		mode: {
			isReadOnly: false,
			branchCreated: false,
			dismissBranchCreated: () => {},
			lastActiveFolder: null,
			mode: 'local',
			activeHandle: null,
			recentHandles: [
				makeHandle(
					'recent-1',
					'unbreakably-long-repository-folder-name-for-mobile-truncation-test'
				),
				makeHandle('recent-2', 'docs')
			],
			hasRemoteCredentials: false,
			remoteUrl: null,
			proxyWarning: null,
			editBranch: null,
			providerId: null,
			parentSha: null,
			lastFetchedAt: null,
			localAdapter: MOCK_ADAPTER,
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
			config,
			status: 'ready',
			error: null,
			isReadOnly: false,
			load: () => Promise.resolve(),
			refresh: () => Promise.resolve(),
			save: () => Promise.resolve()
		},
		templates: {
			templates: SAMPLE_TEMPLATES,
			byType: new Map(SAMPLE_TEMPLATES.map((tpl) => [tpl.id, tpl])),
			status: 'ready',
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
			integrityWarnings: [],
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
			view: 'list',
			setView: () => {}
		},
		theme: {
			preference: 'light',
			theme: 'light',
			setTheme: () => {},
			toggle: () => {}
		},
		ui: {
			mobileNavOpen: false,
			openMobileNav: () => {},
			closeMobileNav: () => {},
			toggleMobileNav: () => {},
			settingsOpen: true,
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

const VIEWPORTS = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 }
] as const;

describe('Mobile responsive Settings, EmptyTrashModal, and TemplateEditor (360x800 & 390x844)', () => {
	beforeEach(() => {
		activeStub = null;
		i18n.locale = 'en';
		document.body.style.backgroundColor = 'var(--background)';
	});

	afterEach(async () => {
		document.body.style.removeProperty('background-color');
		document.body.style.overflow = '';
		await page.viewport(1440, 900);
	});

	it.each(VIEWPORTS)(
		'SettingsPanel fits $width x $height with zero overflow, >=44px targets, >=16px inputs, and 0 axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			activeStub = buildStub();
			render(SettingsPanel);

			const panel = page.getByTestId('settings-panel').element() as HTMLElement;
			const scrollBody = panel.children[1] as HTMLElement;

			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
			expect(scrollBody.scrollWidth).toBeLessThanOrEqual(scrollBody.clientWidth);

			if (width === 360) {
				const closeBtn = page.getByTestId('settings-close').element() as HTMLElement;
				expect(closeBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
				expect(closeBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

				const touchTargetIds = [
					'settings-theme-light',
					'settings-theme-dark',
					'settings-theme-system',
					'settings-lang-en',
					'settings-lang-es',
					'settings-collab-save',
					'settings-collab-test',
					'settings-open-environments',
					'settings-open-deploy',
					'settings-clear-cache',
					'settings-empty-trash'
				];
				for (const id of touchTargetIds) {
					const el = page.getByTestId(id).element() as HTMLElement;
					expect(
						el.getBoundingClientRect().height,
						`${id} height should be >= 44px`
					).toBeGreaterThanOrEqual(44);
				}

				const collabCheckbox = page.getByTestId('settings-collab-enable').element() as HTMLElement;
				expect(collabCheckbox.parentElement!.getBoundingClientRect().height).toBeGreaterThanOrEqual(
					44
				);

				for (const inputId of ['settings-collab-server', 'settings-collab-name']) {
					const input = page.getByTestId(inputId).element() as HTMLInputElement;
					expect(input.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
					expect(parseFloat(getComputedStyle(input).fontSize)).toBeGreaterThanOrEqual(16);
				}

				const recentOpenBtns = page.getByTestId('recent-folder-open').elements() as HTMLElement[];
				const recentForgetBtns = page
					.getByTestId('recent-folder-forget')
					.elements() as HTMLElement[];
				expect(recentOpenBtns.length).toBeGreaterThan(0);
				for (const btn of recentOpenBtns) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
				for (const btn of recentForgetBtns) {
					expect(btn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}

				const templateButtons = Array.from(
					panel.querySelectorAll<HTMLButtonElement>('[data-testid="settings-templates"] button')
				);
				expect(templateButtons.length).toBeGreaterThanOrEqual(3);
				for (const btn of templateButtons) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
			}

			const results = await axe.run(panel, {
				runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
				rules: { region: { enabled: false } }
			});
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'EmptyTrashModal fits $width x $height with zero overflow, >=44px targets, overscroll containment, and 0 axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			render(EmptyTrashModal, {
				open: true,
				adapter: MOCK_ADAPTER,
				count: 3,
				onclose: () => {}
			});

			const confirmBtn = page.getByTestId('empty-trash-confirm').element() as HTMLButtonElement;
			const dialog = confirmBtn.closest('dialog') as HTMLDialogElement;
			expect(dialog).not.toBeNull();
			expect(dialog.open).toBe(true);
			expect(getComputedStyle(dialog).overscrollBehavior).toBe('contain');

			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);

			if (width === 360) {
				const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button'));
				expect(buttons).toHaveLength(3);
				for (const btn of buttons) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
				// Close icon button is the first button and must also be >= 44px wide.
				expect(buttons[0].getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
			}

			const results = await axe.run(dialog, {
				runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
				rules: { region: { enabled: false } }
			});
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'TemplateEditor fits $width x $height with zero overflow, >=44px targets, >=16px inputs, and 0 axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			activeStub = buildStub();
			const { container } = render(TemplateEditor, {
				initialTemplate: SAMPLE_TEMPLATES[0],
				onsave: () => {},
				oncancel: () => {}
			});

			const root = container.firstElementChild as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			if (width === 360) {
				const textInputs = Array.from(
					root.querySelectorAll<HTMLInputElement>('input[type="text"]')
				);
				expect(textInputs.length).toBeGreaterThanOrEqual(6);
				for (const input of textInputs) {
					expect(
						input.getBoundingClientRect().height,
						`input ${input.id || input.placeholder} height`
					).toBeGreaterThanOrEqual(44);
					expect(
						parseFloat(getComputedStyle(input).fontSize),
						`input ${input.id || input.placeholder} font-size`
					).toBeGreaterThanOrEqual(16);
				}

				const selects = Array.from(root.querySelectorAll<HTMLSelectElement>('select'));
				expect(selects.length).toBeGreaterThanOrEqual(1);
				for (const sel of selects) {
					expect(sel.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
					expect(parseFloat(getComputedStyle(sel).fontSize)).toBeGreaterThanOrEqual(16);
				}

				const colorInput = root.querySelector<HTMLInputElement>('input[type="color"]');
				expect(colorInput).not.toBeNull();
				expect(colorInput!.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
				expect(colorInput!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

				const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
				expect(buttons.length).toBeGreaterThan(20);
				for (const btn of buttons) {
					const rect = btn.getBoundingClientRect();
					expect(
						rect.height,
						`button "${btn.getAttribute('aria-label') || btn.textContent?.trim()}" height`
					).toBeGreaterThanOrEqual(44);
					expect(
						rect.width,
						`button "${btn.getAttribute('aria-label') || btn.textContent?.trim()}" width`
					).toBeGreaterThanOrEqual(44);
				}

				const relationPills = Array.from(
					root.querySelectorAll<HTMLLabelElement>('label:has(> input[type="checkbox"].sr-only)')
				);
				expect(relationPills.length).toBeGreaterThan(0);
				for (const pill of relationPills) {
					expect(pill.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
			}

			const results = await axe.run(root, {
				runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
				rules: { region: { enabled: false } }
			});
			expect(results.violations).toEqual([]);
		}
	);
});
