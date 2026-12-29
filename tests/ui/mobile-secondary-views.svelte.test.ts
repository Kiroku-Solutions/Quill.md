import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import axe from 'axe-core';
import SprintView from '../../src/lib/components/SprintView.svelte';
import DeployProtectionCard from '../../src/lib/components/DeployProtectionCard.svelte';
import TeamMembers from '../../src/lib/components/TeamMembers.svelte';
import TeamSessionNotice from '../../src/lib/components/TeamSessionNotice.svelte';
import type { StoreGraph } from '../../src/lib/state/context';
import type { Config, Issue, LoadedIssue } from '../../src/lib/types';
import type { TeamAuditEntry, TeamMember } from '../../src/lib/adapters/team';
import { i18n } from '../../src/lib/ui/i18n/store.svelte';
import { t } from '../../src/lib/ui/strings';
import '../../src/routes/layout.css';

let activeStub: StoreGraph | null = null;
let teamMembersFixture: Pick<TeamMember, 'email' | 'role' | 'allowMultiDevice'>[] = [];
let teamAuditFixture: TeamAuditEntry[] = [];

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

vi.mock('$lib/adapters/team', async () => {
	const actual =
		await vi.importActual<typeof import('../../src/lib/adapters/team')>('$lib/adapters/team');
	return {
		...actual,
		teamRequest: vi.fn(async (path: string) => {
			if (path.endsWith('/members')) return teamMembersFixture;
			if (path.endsWith('/invite')) return { key: 'ABCD-EFGHJ-KLMNP-QRSTV-WXYZ2-34567' };
			if (path.endsWith('/audit')) return teamAuditFixture;
			return {};
		})
	};
});

const CONFIG: Config = {
	product_goal: '',
	definition_of_done: [],
	statuses: [
		{ id: 'open', name: 'Open', color: '#16a34a', category: 'todo' },
		{ id: 'in_progress', name: 'In Progress', color: '#0ea5e9', category: 'doing' },
		{ id: 'done', name: 'Done', color: '#64748b', category: 'done' }
	],
	default_status: 'open',
	labels: [],
	users: [{ id: 'alice', name: 'Alice' }],
	kanban: { columns: ['open', 'in_progress', 'done'] },
	gantt: { group_by: 'issue_type', default_view: 'week' },
	remote: { cors_proxy: '', edit_branch: 'quill-md-very-long-protection-branch-name' }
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
			issueType: 'user-story',
			status: 'open',
			assignee: 'alice',
			labels: [],
			relations: [],
			startDate: '2026-01-02',
			endDate: '2026-01-16',
			duration: null,
			sprintId: null,
			estimate: 3,
			...fields
		},
		integrityHash: null,
		customFields: { ...customFields },
		sections: sections ?? [],
		integrityWarning: false,
		...rest
	};
}

function buildStub(
	issues: readonly Issue[],
	modeOverrides: Partial<StoreGraph['mode']> = {}
): StoreGraph {
	const loaded: LoadedIssue[] = issues.map((issue) => ({
		issue,
		sourcePath: `.quill.md/issues/${issue.id}.md`
	}));
	const byId = new Map(loaded.map((li) => [li.issue.id, li]));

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
			editBranch: 'quill-md-very-long-protection-branch-name',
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
			signOut: () => Promise.resolve(),
			...modeOverrides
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
			templates: [],
			byType: new Map(),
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
			view: 'sprint',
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

describe('Mobile responsive secondary views (360x800 & 390x844)', () => {
	beforeEach(() => {
		activeStub = null;
		i18n.locale = 'en';
		document.body.style.backgroundColor = 'var(--background)';
		teamMembersFixture = [
			{
				email: 'very.long.engineering.lead.name@enterprise-subdomain.example.org',
				role: 'admin',
				allowMultiDevice: true
			},
			{
				email: 'collaborator@example.org',
				role: 'editor',
				allowMultiDevice: false
			}
		];
		teamAuditFixture = [
			{
				time: Date.UTC(2026, 2, 15, 14, 30),
				actor: 'very.long.engineering.lead.name@enterprise-subdomain.example.org',
				action:
					'room.update team/org/repo/quill-md/extremely-long-issue-identifier-without-spaces-for-wrapping.md',
				result: 200,
				commitSha: '1234567890abcdef1234567890abcdef12345678'
			}
		];
	});

	afterEach(async () => {
		document.body.style.removeProperty('background-color');
		await page.viewport(1440, 900);
	});

	it.each(VIEWPORTS)(
		'SprintView fits $width x $height with zero overflow, >=44px targets, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			const sprint1 = makeIssue({
				id: 'sprint-1',
				title: 'Sprint 14 — Mobile Responsive Ergonomics And Zero Overflow Milestone',
				fields: {
					title: 'Sprint 14 — Mobile Responsive Ergonomics And Zero Overflow Milestone',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'sprint',
					status: 'in_progress',
					assignee: null,
					labels: [],
					relations: [],
					startDate: '2026-01-01',
					endDate: '2026-01-14',
					duration: null,
					sprintId: null,
					estimate: null
				}
			});
			const sprint2 = makeIssue({
				id: 'sprint-2',
				title: 'Sprint 15 — Follow-Up Stabilization',
				fields: {
					title: 'Sprint 15 — Follow-Up Stabilization',
					author: 'tester',
					creationDate: '2026-01-15',
					updatedDate: '2026-01-15',
					issueType: 'sprint',
					status: 'open',
					assignee: null,
					labels: [],
					relations: [],
					startDate: '2026-01-15',
					endDate: '2026-01-29',
					duration: null,
					sprintId: null,
					estimate: null
				}
			});
			const epic = makeIssue({
				id: 'epic-1',
				title: 'Mobile Experience Epic',
				fields: {
					title: 'Mobile Experience Epic',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'epic',
					status: 'open',
					assignee: null,
					labels: [],
					relations: [],
					startDate: null,
					endDate: null,
					duration: null,
					sprintId: null,
					estimate: null
				}
			});
			const assignedStory = makeIssue({
				id: 'story-1',
				title: 'UnbreakablyLongAssignedUserStoryTitleThatMustTruncateCleanlyOnMobile',
				fields: {
					title: 'UnbreakablyLongAssignedUserStoryTitleThatMustTruncateCleanlyOnMobile',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'user-story',
					status: 'done',
					assignee: 'alice',
					labels: [],
					relations: [
						{ type: 'parent', id: 'epic-1' },
						{ type: 'relates_to', id: 'sprint-1' }
					],
					startDate: null,
					endDate: null,
					duration: null,
					sprintId: 'sprint-1',
					estimate: 5
				}
			});
			const readyStory = makeIssue({
				id: 'story-2',
				title: 'Ready to plan user story with an epic parent',
				fields: {
					title: 'Ready to plan user story with an epic parent',
					author: 'tester',
					creationDate: '2026-01-01',
					updatedDate: '2026-01-15',
					issueType: 'user-story',
					status: 'open',
					assignee: 'alice',
					labels: [],
					relations: [{ type: 'parent', id: 'epic-1' }],
					startDate: null,
					endDate: null,
					duration: null,
					sprintId: null,
					estimate: 3
				}
			});
			const refinementStory = makeIssue({
				id: 'story-3',
				title: 'Orphan story requiring refinement before sprint planning',
				fields: {
					title: 'Orphan story requiring refinement before sprint planning',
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
				}
			});

			activeStub = buildStub([sprint1, sprint2, epic, assignedStory, readyStory, refinementStory]);
			render(SprintView);

			const root = page.getByTestId('sprint-view').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
			expect(buttons.length).toBeGreaterThanOrEqual(6);
			for (const btn of buttons) {
				expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			const results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'DeployProtectionCard (page & banner) fits $width x $height with zero <pre> overflow, >=44px targets, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			activeStub = buildStub([]);

			const pageView = render(DeployProtectionCard, { variant: 'page' });
			const fullRoot = page.getByTestId('deploy-protection-view').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(fullRoot.scrollWidth).toBeLessThanOrEqual(fullRoot.clientWidth);

			const pageButtons = Array.from(fullRoot.querySelectorAll<HTMLButtonElement>('button'));
			expect(pageButtons.length).toBeGreaterThanOrEqual(5);
			for (const btn of pageButtons) {
				expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			let results = await axe.run(fullRoot, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			await page.getByTestId('deploy-provider-cloudflare').click();
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(fullRoot.scrollWidth).toBeLessThanOrEqual(fullRoot.clientWidth);

			const cfButtons = Array.from(fullRoot.querySelectorAll<HTMLButtonElement>('button'));
			for (const btn of cfButtons) {
				expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			results = await axe.run(fullRoot, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			pageView.unmount();

			render(DeployProtectionCard, { variant: 'banner', ondismiss: () => {} });
			const bannerRoot = page.getByTestId('deploy-protection-banner').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(bannerRoot.scrollWidth).toBeLessThanOrEqual(bannerRoot.clientWidth);

			const bannerButtons = Array.from(bannerRoot.querySelectorAll<HTMLButtonElement>('button'));
			expect(bannerButtons.length).toBeGreaterThanOrEqual(8);
			for (const btn of bannerButtons) {
				expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			results = await axe.run(bannerRoot, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'TeamMembers fits $width x $height across tabs with zero overflow, >=44px targets, >=16px inputs, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			render(TeamMembers, {
				project: '8c622c73-fe27-48f2-af6f-3bfb98cb1b51',
				repository: 'https://github.com/demo/board'
			});

			await expect.element(page.getByText('collaborator@example.org')).toBeVisible();

			await page.getByLabelText('Member email').fill('new.member@example.org');
			await page.getByRole('button', { name: 'Create sign-in link' }).click();
			await expect.element(page.getByTestId('team-generated-code')).toBeVisible();

			const root = page.getByTestId('team-roles-view').element() as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const memberFields = Array.from(
				root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
					'input:not([type="checkbox"]), select'
				)
			);
			expect(memberFields.length).toBeGreaterThanOrEqual(5);
			for (const field of memberFields) {
				expect(field.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				expect(parseFloat(getComputedStyle(field).fontSize)).toBeGreaterThanOrEqual(16);
			}

			const memberButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('button'));
			expect(memberButtons.length).toBeGreaterThanOrEqual(7);
			for (const btn of memberButtons) {
				expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			let results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			await page.getByRole('tab', { name: t('team.tabActivity') }).click();
			await expect.element(page.getByText('room.update', { exact: true })).toBeVisible();
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const searchInput = root.querySelector<HTMLInputElement>('input[type="search"]');
			expect(searchInput).not.toBeNull();
			expect(searchInput!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(parseFloat(getComputedStyle(searchInput!).fontSize)).toBeGreaterThanOrEqual(16);

			results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			await page.getByRole('tab', { name: t('team.tabCredential') }).click();
			const tokenInput = root.querySelector<HTMLInputElement>('#team-rotate-token');
			expect(tokenInput).not.toBeNull();
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
			expect(tokenInput!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(parseFloat(getComputedStyle(tokenInput!).fontSize)).toBeGreaterThanOrEqual(16);

			const rotateBtn = page
				.getByRole('button', { name: t('team.rotate') })
				.element() as HTMLElement;
			expect(rotateBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

			results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);

	it.each(VIEWPORTS)(
		'TeamSessionNotice fits $width x $height with zero overflow, >=44px action button, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			const member: TeamMember = {
				project: '8c622c73-fe27-48f2-af6f-3bfb98cb1b51',
				role: 'admin',
				branch: 'quill-md',
				issueRoot: null,
				email: 'very.long.admin.email.address@enterprise-subdomain.example.org',
				repository: 'https://github.com/demo/board',
				emailLoginAvailable: true,
				emailVerified: false,
				sessionExpiresAt: Date.now() + 60 * 60_000
			};

			render(TeamSessionNotice, { member });

			const expiry = page.getByTestId('team-session-expiry').element() as HTMLElement;
			const alertRoot = expiry.closest('[role="alert"], [role="status"], div') as HTMLElement;
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(alertRoot.scrollWidth).toBeLessThanOrEqual(alertRoot.clientWidth);

			const verifyBtn = page
				.getByRole('button', { name: 'Verify recovery email' })
				.element() as HTMLElement;
			expect(verifyBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

			const results = await axe.run(document.body, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
		}
	);
});
