/**
 * KanbanView.svelte — drag-and-drop + keyboard parity (NFR-4, sub-phase 6E).
 *
 * Verifies the 6E acceptance criteria from the brief:
 *   - Three columns, three cards, one card per column.
 *   - Focus a card, press `→`, the card's status changes to the
 *     next column's status.
 *   - Press `Enter`, the editor opens with the focused card's issue.
 *   - In Remote Mode the keyboard reorder is a no-op (no store
 *     update).
 *
 * The test uses the same `vi.mock('$lib/state', …)` pattern as
 * 6C / 6D: the `$lib/state` barrel is replaced with a side-effect-
 * free stub that satisfies the public `StoreGraph` surface. The
 * stub records the calls made to `issues.update` and `editor.open`
 * so the assertions can verify the keyboard path's reach into the
 * store.
 *
 * Vitest project: `client` (Playwright Chromium). The wildcard
 * `tests/ui/*.svelte.test.ts` exclude in `vite.config.ts` keeps this
 * file out of the `server` project, where `vitest/browser` (and
 * the svelte-dnd-action sub-imports the component pulls) would not
 * resolve.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { SvelteMap } from 'svelte/reactivity';
import KanbanDndHarness from './KanbanDndHarness.svelte';
import type { StoreGraph } from '../../src/lib/state/context';
import type { Config, Issue, LoadedIssue } from '../../src/lib/types';

// ─── Module-level stub binding ────────────────────────────────────────────
//
// Same pattern as `tests/ui/recent-folders.svelte.test.ts`. Svelte
// context is illegal outside a component, so the stub lives in a
// module-level `let`. The mock factory returns `getStores` /
// `setStores` closures that read/write the active stub.

interface UpdateCall {
	id: string;
	patch: Record<string, unknown>;
}
interface OpenCall {
	id: string;
}

let activeStub: StoreGraph | null = null;
const updateCalls: UpdateCall[] = [];
const openCalls: OpenCall[] = [];

vi.mock('$lib/state', () => ({
	getStores: () => {
		if (!activeStub) {
			throw new Error('Mock: setStoresStub() was not called before render.');
		}
		return activeStub;
	},
	setStores: (stores: StoreGraph) => {
		activeStub = stores;
		return stores;
	}
}));

// ─── Fixture ──────────────────────────────────────────────────────────────

const CONFIG: Config = {
	product_goal: '',
	definition_of_done: [],
	statuses: [
		{ id: 'open', name: 'Open', color: '#0f0', category: 'todo' },
		{ id: 'in_progress', name: 'In Progress', color: '#ff0', category: 'doing' },
		{ id: 'closed', name: 'Closed', color: '#888', category: 'done' }
	],
	default_status: 'open',
	labels: [],
	users: [],
	kanban: { columns: ['open', 'in_progress', 'closed'] },
	gantt: { group_by: 'issue_type', default_view: 'week' },
	remote: { cors_proxy: '' }
};

function makeIssue(id: string, status: string, title: string): Issue {
	return {
		id,
		fields: {
			title,
			author: 'tester',
			creationDate: '2026-01-01',
			updatedDate: '2026-01-01',
			issueType: 'task',
			status,
			assignee: null,
			labels: [],
			relations: [],
			startDate: null,
			endDate: null,
			duration: null,
			sprintId: null,
			estimate: null
		},
		integrityHash: null,
		customFields: {},
		sections: [],
		integrityWarning: false
	};
}

function buildStub(issues: readonly Issue[], mode: 'local' | 'remote'): StoreGraph {
	const loaded: LoadedIssue[] = issues.map((iss) => ({
		issue: iss,
		sourcePath: `.quill.md/issues/${String(iss.id).padStart(4, '0')}-${iss.fields.title.toLowerCase()}.md`
	}));
	const byId = new SvelteMap<string, LoadedIssue>(loaded.map((li) => [li.issue.id, li]));
	const byStatus = new Map<string, LoadedIssue[]>();
	for (const li of loaded) {
		const bucket = byStatus.get(li.issue.fields.status);
		if (bucket) bucket.push(li);
		else byStatus.set(li.issue.fields.status, [li]);
	}
	return {
		todo: {} as unknown as StoreGraph['todo'],
		mode: {
			isReadOnly: false,
			branchCreated: false,
			dismissBranchCreated: () => {},
			lastActiveFolder: null,
			mode,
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
			templates: [],
			byType: new Map(),
			status: 'idle',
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
			get byId() {
				return byId;
			},
			get byStatus() {
				return byStatus;
			},
			integrityWarnings: [],
			status: 'ready',
			error: null,
			load: () => Promise.resolve(),
			create: () => Promise.resolve(1 as never),
			importIssue: () => Promise.resolve(1 as never),
			update: (id: string, patch: Record<string, unknown>) => {
				updateCalls.push({ id: String(id), patch });
				const li = byId.get(id);
				if (li) {
					// Mirror the store's behaviour: update in memory.
					const fields = { ...li.issue.fields, ...(patch.fields as Partial<Issue['fields']>) };
					const updated = { ...li, issue: { ...li.issue, fields } };
					byId.set(id, updated);
					// Drop & rebuild the byStatus index so a re-render
					// reflects the new column.
					for (const [k, v] of byStatus) {
						byStatus.set(
							k,
							v.filter((x) => x.issue.id !== id)
						);
					}
					const bucket = byStatus.get(fields.status);
					if (bucket) bucket.push(updated);
					else byStatus.set(fields.status, [updated]);
				}
			},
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
			open: async (id: string) => {
				openCalls.push({ id });
			},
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
			view: 'kanban',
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

// ─── Tests ────────────────────────────────────────────────────────────────

describe('KanbanView — keyboard parity (NFR-4)', () => {
	beforeEach(() => {
		activeStub = null;
		updateCalls.length = 0;
		openCalls.length = 0;
	});

	it('renders one card per column with the status as the column key', async () => {
		activeStub = buildStub(
			[
				makeIssue('1', 'open', 'First issue'),
				makeIssue('2', 'in_progress', 'Second issue'),
				makeIssue('3', 'closed', 'Third issue')
			],
			'local'
		);
		render(KanbanDndHarness);

		const cards = page.getByTestId('kanban-card').elements();
		expect(cards).toHaveLength(3);

		const columns = page.getByTestId('kanban-column').elements();
		expect(columns).toHaveLength(3);
	});

	it('moves a card to the next column on ArrowRight and updates the store', async () => {
		activeStub = buildStub(
			[
				makeIssue('1', 'open', 'First issue'),
				makeIssue('2', 'in_progress', 'Second issue'),
				makeIssue('3', 'closed', 'Third issue')
			],
			'local'
		);
		render(KanbanDndHarness);

		// Focus the "First issue" card (status='open', column=open).
		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		expect(firstCard).not.toBeNull();
		firstCard?.focus();
		expect(document.activeElement).toBe(firstCard);

		// Press ArrowRight — the card should move to the next column
		// (in_progress). The keyboard handler calls issues.update
		// with `{ status: 'in_progress' }` then issues.save.
		await userEvent.keyboard('{ArrowRight}');

		expect(updateCalls).toHaveLength(1);
		expect(updateCalls[0]).toEqual({ id: '1', patch: { fields: { status: 'in_progress' } } });
	});

	it('opens the editor when a card is clicked', async () => {
		activeStub = buildStub(
			[
				makeIssue('1', 'open', 'First issue'),
				makeIssue('2', 'in_progress', 'Second issue'),
				makeIssue('3', 'closed', 'Third issue')
			],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = page.getByTestId('kanban-card').first();
		await firstCard.click();

		expect(openCalls).toEqual([{ id: '1' }]);
	});

	it('moves a card to the previous column on ArrowLeft', async () => {
		activeStub = buildStub(
			[
				makeIssue('1', 'open', 'First issue'),
				makeIssue('2', 'in_progress', 'Second issue'),
				makeIssue('3', 'closed', 'Third issue')
			],
			'local'
		);
		render(KanbanDndHarness);

		const secondCard = document.querySelector<HTMLElement>('[data-card-id="2"]');
		expect(secondCard).not.toBeNull();
		secondCard?.focus();

		await userEvent.keyboard('{ArrowLeft}');

		expect(updateCalls).toEqual([{ id: '2', patch: { fields: { status: 'open' } } }]);
	});

	it('keyboard reorder commits in Remote Mode (FR-5 / FR-16)', async () => {
		activeStub = buildStub(
			[
				makeIssue('1', 'open', 'First issue'),
				makeIssue('2', 'in_progress', 'Second issue'),
				makeIssue('3', 'closed', 'Third issue')
			],
			'remote'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		expect(firstCard).not.toBeNull();
		firstCard?.focus();

		await userEvent.keyboard('{ArrowRight}');

		// Remote Edit Mode: keyboard reorder is no longer a no-op.
		// The store update fires; the commit queue coalesces with
		// subsequent drags within the debounce window.
		expect(updateCalls).toEqual([{ id: '1', patch: { fields: { status: 'in_progress' } } }]);
		// F2 still opens the editor in Remote Mode. Focus follows the
		// move onto the next card in the destination column (card 2
		// was already in `in_progress` and occupies the slot card 1
		// just moved into), so F2 opens card 2's editor.
		await userEvent.keyboard('{F2}');
		expect(openCalls).toEqual([{ id: '2' }]);
	});

	// ─── Step 8 — WAI-ARIA DnD keyboard parity (NFR-4) ──────────────────
	//
	// The "pickup / drop" handshake is the screen-reader-friendly
	// parallel to the arrow-key commit path. Arrow keys alone still
	// commit (ERS NFR-4); Space / Enter + arrow keys does the same
	// thing with explicit pickup / drop announcements.

	it('picks up a card on Space and announces the pickup (aria-live)', async () => {
		activeStub = buildStub(
			[makeIssue('1', 'open', 'First issue'), makeIssue('2', 'in_progress', 'Second issue')],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		expect(firstCard).not.toBeNull();
		firstCard?.focus();

		await userEvent.keyboard(' ');

		// No store update should fire — pickup is a pure UI handshake.
		expect(updateCalls).toEqual([]);
		// Card should be marked as lifted for screen readers.
		expect(firstCard?.getAttribute('data-lifted')).toBe('true');
		expect(firstCard?.getAttribute('aria-pressed')).toBe('true');
		// Live region should announce the pickup.
		const live = document.querySelector<HTMLElement>('[data-testid="kanban-live"]');
		expect(live?.textContent ?? '').toMatch(/Picked up item 1/);
	});

	it('drops a lifted card on a second Space and announces the drop', async () => {
		activeStub = buildStub(
			[makeIssue('1', 'open', 'First issue'), makeIssue('2', 'in_progress', 'Second issue')],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		firstCard?.focus();

		// Pickup
		await userEvent.keyboard(' ');
		expect(firstCard?.getAttribute('data-lifted')).toBe('true');

		// Drop in place
		await userEvent.keyboard(' ');

		expect(firstCard?.getAttribute('data-lifted')).toBe('false');
		const live = document.querySelector<HTMLElement>('[data-testid="kanban-live"]');
		expect(live?.textContent ?? '').toMatch(/Dropped item 1 in column Open/);
		// No cross-column move → no store update.
		expect(updateCalls).toEqual([]);
	});

	it('moves a lifted card with ArrowRight and commits on the implicit drop', async () => {
		activeStub = buildStub(
			[
				makeIssue('1', 'open', 'First issue'),
				makeIssue('2', 'in_progress', 'Second issue'),
				makeIssue('3', 'closed', 'Third issue')
			],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		firstCard?.focus();

		// Pickup → ArrowRight (move) → implicit drop on the move.
		await userEvent.keyboard(' ');
		await userEvent.keyboard('{ArrowRight}');

		expect(updateCalls).toHaveLength(1);
		expect(updateCalls[0]).toEqual({ id: '1', patch: { fields: { status: 'in_progress' } } });

		// The lifted flag is cleared on the implicit drop.
		await expect
			.element(
				page
					.getByRole('group', { name: 'In Progress' })
					.getByTestId('kanban-card')
					.filter({ hasText: 'First issue' })
			)
			.toHaveAttribute('data-lifted', 'false');
		const live = document.querySelector<HTMLElement>('[data-testid="kanban-live"]');
		expect(live?.textContent ?? '').toMatch(/Dropped item 1 in column In Progress/);
	});

	it('cancels a pickup on Escape and announces the cancellation', async () => {
		activeStub = buildStub(
			[makeIssue('1', 'open', 'First issue'), makeIssue('2', 'in_progress', 'Second issue')],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		firstCard?.focus();

		await userEvent.keyboard(' ');
		expect(firstCard?.getAttribute('data-lifted')).toBe('true');

		await userEvent.keyboard('{Escape}');

		expect(firstCard?.getAttribute('data-lifted')).toBe('false');
		// No store update from a cancelled pickup.
		expect(updateCalls).toEqual([]);
		const live = document.querySelector<HTMLElement>('[data-testid="kanban-live"]');
		expect(live?.textContent ?? '').toMatch(/Cancelled move of item 1/);
	});

	it('opens the editor on F2 (the WAI-ARIA activate verb)', async () => {
		activeStub = buildStub(
			[makeIssue('1', 'open', 'First issue'), makeIssue('2', 'in_progress', 'Second issue')],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		firstCard?.focus();

		await userEvent.keyboard('{F2}');

		expect(openCalls).toEqual([{ id: '1' }]);
		// F2 is not a pickup — the card stays un-lifted.
		expect(firstCard?.getAttribute('data-lifted')).toBe('false');
		// F2 is not a DnD move — no store update.
		expect(updateCalls).toEqual([]);
	});

	it('opens the editor on the `o` mnemonic key', async () => {
		activeStub = buildStub(
			[makeIssue('1', 'open', 'First issue'), makeIssue('2', 'in_progress', 'Second issue')],
			'local'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		firstCard?.focus();

		await userEvent.keyboard('o');

		expect(openCalls).toEqual([{ id: '1' }]);
	});

	it('pickup handshake commits in Remote Mode (FR-5 / FR-16)', async () => {
		activeStub = buildStub(
			[makeIssue('1', 'open', 'First issue'), makeIssue('2', 'in_progress', 'Second issue')],
			'remote'
		);
		render(KanbanDndHarness);

		const firstCard = document.querySelector<HTMLElement>('[data-card-id="1"]');
		firstCard?.focus();

		// Pickup is purely UI (no store update) — same as Local Mode.
		await userEvent.keyboard(' ');
		expect(updateCalls).toEqual([]);

		// A subsequent arrow with the lift active commits the move.
		await userEvent.keyboard('{ArrowRight}');
		expect(updateCalls).toEqual([{ id: '1', patch: { fields: { status: 'in_progress' } } }]);

		// F2 opens the editor of the focused card. Focus follows the
		// move onto card 2 (the next card in the destination column).
		await userEvent.keyboard('{F2}');
		expect(openCalls).toEqual([{ id: '2' }]);
	});
});

describe('configured status names', () => {
	it('places all 21 name-based issues in the configured columns', () => {
		activeStub = buildStub(
			Array.from({ length: 21 }, (_, i) =>
				makeIssue(String(i), CONFIG.statuses[i % 3].name, 'Scrum issue')
			),
			'local'
		);
		render(KanbanDndHarness);
		expect(page.getByTestId('kanban-card').elements()).toHaveLength(21);
		expect(
			page
				.getByTestId('kanban-column-header')
				.elements()
				.map((el) => el.textContent?.trim())
		).toEqual(['Open', 'In Progress', 'Closed']);
	});
	it('filters by configured status ID and assignee together', () => {
		const items = [
			makeIssue('1', 'In Progress', 'Keep'),
			makeIssue('2', 'in_progress', 'Wrong owner'),
			makeIssue('3', 'open', 'Wrong column')
		];
		items[0].fields.assignee = items[2].fields.assignee = 'ana';
		activeStub = buildStub(items, 'local');
		Object.assign(activeStub.filter.filter, { status: 'in_progress', assignee: 'ana' });
		render(KanbanDndHarness);
		expect(
			page
				.getByTestId('kanban-card')
				.elements()
				.map((el) => el.getAttribute('data-card-id'))
		).toEqual(['1']);
	});
});

describe('Kanban layout and navigation', () => {
	it('renders a basic ID instead of raw UUID while keeping the card within its lane', async () => {
		const id = '78096126-aded-4762-a4f1-3adc6f4763a1';
		const issue = makeIssue(id, 'open', 'Sprint 10');
		issue.fields.assignee = 'ana';
		activeStub = buildStub([issue, makeIssue('2', 'in_progress', 'Unowned task')], 'local');
		render(KanbanDndHarness);
		const card = page.getByRole('button', { name: /Sprint 10.*Assignee: ana/ });
		await expect.element(card.getByText('#1', { exact: true })).toBeVisible();
		await expect.element(card.getByText(/78096126/)).not.toBeInTheDocument();
		const lane = page.getByRole('group', { name: 'Open', exact: true }).element();
		expect(card.element().getBoundingClientRect().right).toBeLessThanOrEqual(
			lane.getBoundingClientRect().right
		);
		await expect
			.element(page.getByRole('button', { name: /Unowned task.*Unassigned/ }))
			.toBeVisible();
	});

	it('scrolls to columns beyond the viewport and changes density', async () => {
		await page.viewport(390, 800);
		activeStub = buildStub([makeIssue('1', 'open', 'First task')], 'local');
		render(KanbanDndHarness);
		const board = page.getByRole('region', { name: 'Board columns' }).element();
		await page.getByRole('button', { name: 'Next columns' }).click();
		await expect.poll(() => board.scrollLeft).toBeGreaterThan(0);
		const originalWidth = board.scrollWidth;
		await page.getByRole('button', { name: 'Zoom in' }).click();
		await expect.poll(() => board.scrollWidth).toBeGreaterThan(originalWidth);
		await expect.element(page.getByText('Spacious', { exact: true })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
		await page.viewport(1440, 900);
	});
});

describe('Kanban status controls', () => {
	beforeEach(() => {
		updateCalls.length = 0;
	});

	it('drops a legacy card into a configured column and saves its ID', async () => {
		activeStub = buildStub([makeIssue('4', 'Open', 'Drag this')], 'remote');
		const save = vi.spyOn(activeStub.issues, 'save');
		render(KanbanDndHarness);
		const card = page.getByTestId('kanban-card').element();
		const destination = page.getByRole('group', { name: 'In Progress' }).element();
		const dataTransfer = new DataTransfer();
		card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
		destination.dispatchEvent(
			new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer })
		);
		destination.dispatchEvent(
			new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer })
		);
		expect(updateCalls).toEqual([{ id: '4', patch: { fields: { status: 'in_progress' } } }]);
		expect(save).toHaveBeenCalledWith('4');
		await expect
			.element(page.getByRole('group', { name: 'In Progress' }).getByTestId('kanban-card'))
			.toBeVisible();
	});

	it('keeps the status selector focused after a card moves', async () => {
		activeStub = buildStub([makeIssue('4', 'Open', 'Move me')], 'local');
		render(KanbanDndHarness);
		const select = page.getByRole('combobox');
		(select.element() as HTMLElement).focus();
		await select.selectOptions('in_progress');
		await expect
			.element(page.getByRole('group', { name: 'In Progress' }).getByRole('combobox'))
			.toHaveFocus();
	});

	it('requires Definition of Done confirmation before saving a status chosen without dragging', async () => {
		activeStub = buildStub([makeIssue('4', 'Open', 'Review me')], 'local');
		Object.assign(activeStub.config, { config: { ...CONFIG, definition_of_done: ['Reviewed'] } });
		const save = vi.spyOn(activeStub.issues, 'save');
		render(KanbanDndHarness);
		await page.getByRole('combobox').selectOptions('closed');
		expect(save).not.toHaveBeenCalled();
		expect(page.getByRole('combobox').element()).toHaveProperty('value', 'open');
		await expect.element(page.getByRole('button', { name: 'Confirm' })).toBeDisabled();
		await page.getByRole('checkbox').click();
		await page.getByRole('button', { name: 'Confirm' }).click();
		expect(updateCalls).toEqual([{ id: '4', patch: { fields: { status: 'closed' } } }]);
		expect(save).toHaveBeenCalledWith('4');
	});

	it('shows legacy cards in read-only mode and prevents status changes', async () => {
		activeStub = buildStub([makeIssue('4', 'Open', 'Read me')], 'remote');
		Object.assign(activeStub.mode, { isReadOnly: true });
		render(KanbanDndHarness);
		const card = page.getByTestId('kanban-card').element() as HTMLButtonElement;
		expect(card.draggable).toBe(false);
		expect(page.getByRole('combobox').elements()).toHaveLength(0);
		card.focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(updateCalls).toEqual([]);
	});
});
