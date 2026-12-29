import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import axe from 'axe-core';
import ListView from '../../src/lib/components/ListView.svelte';
import BacklogView from '../../src/lib/components/BacklogView.svelte';
import EditorPanel from '../../src/lib/components/EditorPanel.svelte';
import type { StoreGraph } from '../../src/lib/state/context';
import type { Config, Issue, LoadedIssue, Template } from '../../src/lib/types';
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
	},
	brandIssueId: (id: string) => id as never
}));

const CONFIG: Config = {
	product_goal: '',
	definition_of_done: [],
	statuses: [
		{ id: 'open', name: 'Open', color: '#16a34a', category: 'todo' },
		{ id: 'in_progress', name: 'In Progress', color: '#0ea5e9', category: 'doing' },
		{ id: 'done', name: 'Done', color: '#64748b', category: 'done' }
	],
	default_status: 'open',
	labels: [
		{ id: 'mobile', name: 'Mobile', color: '#0ea5e9' },
		{ id: 'a11y', name: 'Accessibility', color: '#16a34a' }
	],
	users: [
		{ id: 'alice', name: 'Alice' },
		{ id: 'bob', name: 'Bob' }
	],
	kanban: { columns: ['open', 'in_progress', 'done'] },
	gantt: { group_by: 'issue_type', default_view: 'week' },
	remote: { cors_proxy: '' }
};

const TASK_TEMPLATE: Template = {
	id: 'task',
	name: 'Task',
	icon: 'check-square',
	color: '#0ea5e9',
	default_status: 'open',
	fields: [
		{ id: 1, key: 'summary', name: 'Summary', type: 'text', obligatory: true },
		{ id: 2, key: 'start_date', name: 'Start date', type: 'date', obligatory: false },
		{ id: 3, key: 'estimate', name: 'Estimate', type: 'number', obligatory: false },
		{
			id: 4,
			key: 'priority',
			name: 'Priority',
			type: 'select',
			obligatory: false,
			options: ['high', 'medium', 'low']
		},
		{
			id: 5,
			key: 'labels',
			name: 'Labels',
			type: 'multi-select',
			obligatory: false,
			options_source: 'config.labels'
		},
		{ id: 6, key: 'relations', name: 'Relations', type: 'relations', obligatory: false }
	],
	sections: [
		{ id: 1, key: 'description', name: 'Description', obligatory: false, default: 'Task details' },
		{
			id: 2,
			key: 'acceptance_criteria',
			name: 'Acceptance Criteria',
			obligatory: false,
			default: '- [ ] Verified on mobile'
		}
	]
};

function makeIssue(overrides: Partial<Issue> & { id: string; title: string }): Issue {
	const { id, title, fields, customFields, sections, ...rest } = overrides;
	return {
		id,
		fields: {
			title,
			author: 'tester',
			creationDate: '2026-01-01',
			updatedDate: '2026-01-15',
			issueType: 'task',
			status: 'open',
			assignee: 'alice',
			labels: ['mobile'],
			relations: [],
			startDate: '2026-01-02',
			endDate: null,
			duration: null,
			sprintId: null,
			estimate: 3,
			...fields
		},
		integrityHash: null,
		customFields: { ...customFields },
		sections: sections ?? [
			{ name: 'Description', markdown: 'Task details' },
			{ name: 'Acceptance Criteria', markdown: '- [ ] Verified on mobile' }
		],
		integrityWarning: false,
		...rest
	};
}

function buildStub(issues: readonly Issue[], activeEditorId: string | null = null): StoreGraph {
	const loaded: LoadedIssue[] = issues.map((issue) => ({
		issue,
		sourcePath: `.quill.md/issues/${issue.id}.md`
	}));
	const byId = new Map(loaded.map((li) => [li.issue.id, li]));
	const draft = activeEditorId ? (byId.get(activeEditorId) ?? null) : null;

	return {
		todo: {} as unknown as StoreGraph['todo'],
		mode: {
			isReadOnly: false,
			branchCreated: false,
			dismissBranchCreated: () => {},
			lastActiveFolder: null,
			mode: 'local',
			activeHandle: null,
			recentHandles: [],
			hasRemoteCredentials: false,
			remoteUrl: null,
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
			config: CONFIG,
			status: 'ready',
			error: null,
			isReadOnly: false,
			load: () => Promise.resolve(),
			refresh: () => Promise.resolve(),
			save: () => Promise.resolve()
		},
		templates: {
			templates: [TASK_TEMPLATE],
			byType: new Map([[TASK_TEMPLATE.id, TASK_TEMPLATE]]),
			status: 'ready',
			error: null,
			load: () => Promise.resolve(),
			reload: () => Promise.resolve()
		},
		issues: {
			get issues() {
				return loaded;
			},
			dirty: new Set(),
			pendingSaves: new Map(),
			errors: new Map(),
			byId,
			byStatus: new Map(),
			integrityWarnings: [],
			status: 'ready',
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
			activeId: activeEditorId,
			draft,
			isDirty: activeEditorId !== null,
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
			settingsOpen: false,
			mobileNavOpen: false,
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

const VIEWPORTS = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 }
] as const;

describe('Mobile responsive core views (360x800 & 390x844)', () => {
	beforeEach(() => {
		activeStub = null;
		i18n.locale = 'en';
		document.body.style.backgroundColor = 'var(--background)';
	});

	afterEach(async () => {
		document.body.style.removeProperty('background-color');
		await page.viewport(1440, 900);
	});

	it.each(VIEWPORTS)(
		'ListView fits $width x $height with zero overflow, >=44px targets, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			activeStub = buildStub([
				makeIssue({
					id: '1',
					title: 'UnbreakablyLongIssueTitleForMobileViewportTestingWithoutOverflow'
				}),
				makeIssue({
					id: '2',
					title: 'Second mobile task',
					fields: {
						title: 'Second mobile task',
						author: 'tester',
						creationDate: '2026-01-01',
						updatedDate: '2026-01-16',
						issueType: 'bug',
						status: 'in_progress',
						assignee: 'bob',
						labels: ['a11y'],
						relations: [],
						startDate: null,
						endDate: null,
						duration: null,
						sprintId: null,
						estimate: null
					}
				})
			]);
			render(ListView);

			const root = page.getByTestId('list-view').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			if (width === 360) {
				const titleSortBtn = page
					.getByRole('button', { name: 'title', exact: true })
					.element() as HTMLElement;
				expect(titleSortBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

				const firstRow = root.querySelector<HTMLElement>('[data-row-id="1"]');
				expect(firstRow).not.toBeNull();
				expect(firstRow!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			const results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'BacklogView fits $width x $height with zero overflow, >=44px targets, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			const epic = makeIssue({
				id: 'epic-1',
				title: 'Core Mobile Responsive Refactoring Initiative With A Very Long Heading',
				fields: {
					title: 'Core Mobile Responsive Refactoring Initiative With A Very Long Heading',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'epic',
					status: 'open',
					assignee: 'alice',
					labels: [],
					relations: [],
					startDate: null,
					endDate: null,
					duration: null,
					sprintId: null,
					estimate: null
				}
			});
			const story = makeIssue({
				id: 'story-1',
				title: 'As a mobile user I can read backlog stories cleanly without cramped badges',
				fields: {
					title: 'As a mobile user I can read backlog stories cleanly without cramped badges',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'user-story',
					status: 'in_progress',
					assignee: 'alice',
					labels: [],
					relations: [{ type: 'parent', id: 'epic-1' }],
					startDate: null,
					endDate: null,
					duration: null,
					sprintId: null,
					estimate: 5
				},
				customFields: { story_points: 5, priority: 'medium' }
			});
			const orphanStory = makeIssue({
				id: 'story-2',
				title: 'Standalone unparented story',
				fields: {
					title: 'Standalone unparented story',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'user-story',
					status: 'open',
					assignee: null,
					labels: [],
					relations: [],
					startDate: null,
					endDate: null,
					duration: null,
					sprintId: null,
					estimate: 2
				},
				customFields: { story_points: 2, priority: 'high' }
			});

			activeStub = buildStub([epic, story, orphanStory]);
			render(BacklogView);

			const root = page.getByTestId('backlog-view').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			if (width === 360) {
				const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
				expect(buttons.length).toBeGreaterThanOrEqual(4);
				for (const btn of buttons) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
			}

			const results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'EditorPanel & FormFields fit $width x $height with zero overflow, >=44px targets, 16px inputs, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			const relatedIssue = makeIssue({ id: '99', title: 'Related dependency item' });
			const activeIssue = makeIssue({
				id: '42',
				title: 'Mobile editor ergonomics check',
				fields: {
					title: 'Mobile editor ergonomics check',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'task',
					status: 'open',
					assignee: 'alice',
					labels: ['mobile'],
					relations: [{ type: 'relates_to', id: '99' }],
					startDate: '2026-01-05',
					endDate: null,
					duration: null,
					sprintId: null,
					estimate: 8
				},
				customFields: { summary: 'Ensure comfortable mobile editing', priority: 'high' }
			});

			activeStub = buildStub([activeIssue, relatedIssue], '42');
			render(EditorPanel);

			const panel = page.getByTestId('editor-panel').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);

			if (width === 360) {
				const closeBtn = page.getByTestId('editor-panel-close').element() as HTMLElement;
				const exportBtn = page.getByTestId('editor-panel-export').element() as HTMLElement;
				const saveBtn = page.getByTestId('editor-panel-save').element() as HTMLElement;
				const discardBtn = page.getByTestId('editor-panel-discard').element() as HTMLElement;
				const deleteBtn = page.getByTestId('editor-panel-delete').element() as HTMLElement;

				for (const el of [closeBtn, exportBtn, saveBtn, discardBtn, deleteBtn]) {
					expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}

				const textInput = panel.querySelector<HTMLInputElement>(
					'[data-field-key="summary"] input[type="text"]'
				);
				const selectEl = panel.querySelector<HTMLSelectElement>(
					'[data-field-key="priority"] select'
				);
				const metaStatusSelect = panel.querySelector<HTMLSelectElement>('#editor-meta-status');
				expect(textInput).not.toBeNull();
				expect(selectEl).not.toBeNull();
				expect(metaStatusSelect).not.toBeNull();

				for (const control of [textInput!, selectEl!, metaStatusSelect!]) {
					expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
					expect(parseFloat(getComputedStyle(control).fontSize)).toBeGreaterThanOrEqual(16);
				}
			}

			const results = await axe.run(panel, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);
});
