import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import axe from 'axe-core';
import FilterBar from '../../src/lib/components/FilterBar.svelte';
import { createFilterStore } from '../../src/lib/state/filter.svelte';
import { i18n } from '../../src/lib/ui/i18n/store.svelte';
import '../../src/routes/layout.css';

const filter = createFilterStore();
const stores = {
	filter,
	view: { view: 'kanban' },
	config: {
		config: {
			statuses: [
				{ id: 'open', name: 'Ready to start', category: 'todo' },
				{ id: 'done', name: 'Finished', category: 'done' }
			],
			users: [
				{ id: 'user-uuid-123', name: 'Camilo' },
				{ id: 'user-uuid-456', name: 'Valeria' }
			]
		}
	},
	templates: { templates: [{ id: 'bug', name: 'Bug report' }] },
	issues: {
		byId: new Map([
			[
				'sprint-uuid-123',
				{
					issue: {
						id: 'sprint-uuid-123',
						fields: { title: 'Sprint 10', issueType: 'sprint', assignee: null }
					}
				}
			],
			[
				'issue-uuid-1',
				{
					issue: {
						id: 'issue-uuid-1',
						fields: { title: 'Fix auth redirect', issueType: 'bug', assignee: 'user-uuid-123' }
					}
				}
			]
		])
	}
};
vi.mock('$lib/state', () => ({ getStores: () => stores }));

describe('Workspace filters', () => {
	beforeEach(() => {
		filter.clear();
		localStorage.removeItem('quill.md.currentUserId');
		localStorage.removeItem('quill.md.collabName');
		stores.view.view = 'kanban';
		i18n.locale = 'en';
	});
	afterEach(async () => {
		document.documentElement.classList.remove('dark');
		document.body.style.removeProperty('background-color');
		localStorage.removeItem('quill.md.currentUserId');
		localStorage.removeItem('quill.md.collabName');
		i18n.locale = 'en';
		await page.viewport(1440, 900);
	});

	it('starts with search and status, accurate defaults, optional criteria hidden, and a single Assignee control', async () => {
		render(FilterBar);
		await expect
			.element(page.getByRole('searchbox', { name: 'Search', exact: true }))
			.toBeVisible();
		await expect
			.element(page.getByRole('combobox', { name: 'Status', exact: true }))
			.toHaveValue('');
		await expect.element(page.getByTestId('filter-overlay')).not.toBeVisible();
		await page.getByTestId('filter-trigger').click();
		await expect.element(page.getByTestId('filter-overlay')).toBeVisible();
		await expect.element(page.getByRole('combobox', { name: 'Completion' })).toHaveValue('');
		// No duplicate native Assignee <select>; only the unified AssigneeFilterPopover control exists.
		expect(page.getByRole('combobox', { name: 'Assignee', exact: true }).elements()).toHaveLength(
			0
		);
		await expect.element(page.getByTestId('assignee-filter-trigger')).toBeVisible();
		expect(filter.filter).toEqual({});
	});

	it('opens Filters in the top layer without pushing layout below', async () => {
		render(FilterBar);
		const root = page.getByTestId('workspace-filters').element();
		const heightBefore = root.getBoundingClientRect().height;

		const trigger = page.getByTestId('filter-trigger');
		await trigger.click();

		const overlay = page.getByTestId('filter-overlay').element();
		await expect.element(page.getByTestId('filter-overlay')).toBeVisible();
		expect(overlay.tagName).toBe('DIALOG');
		expect(overlay.hasAttribute('role')).toBe(false);
		expect(overlay.hasAttribute('aria-modal')).toBe(false);

		// Top-layer dialog must not expand the inline filter bar height.
		const heightAfter = root.getBoundingClientRect().height;
		expect(heightAfter).toBe(heightBefore);
	});

	it('selects human-readable names via unified Assignee control and keeps applied criteria visible after closing', async () => {
		render(FilterBar);
		const toggle = page.getByTestId('filter-trigger');
		await toggle.click();
		await page.getByTestId('assignee-filter-trigger').click();
		await page.getByTestId('assignee-row-user-uuid-123').getByRole('checkbox').click();
		await page
			.getByRole('combobox', { name: 'Sprint', exact: true })
			.selectOptions('sprint-uuid-123');
		await page.getByTestId('filter-overlay-done').click();
		await expect.element(page.getByTestId('filter-overlay')).not.toBeVisible();

		expect(filter.filter).toEqual({ assignee: 'user-uuid-123', sprintId: 'sprint-uuid-123' });
		await expect
			.element(page.getByRole('button', { name: 'Remove filter: Assignee: Camilo', exact: true }))
			.toBeVisible();
		await page
			.getByRole('button', { name: 'Remove filter: Sprint: Sprint 10', exact: true })
			.click();
		expect(filter.filter).toEqual({ assignee: 'user-uuid-123' });
	});

	it('opens identity picker on My Issues when current user is unset (not Filters), then toggles directly', async () => {
		render(FilterBar);
		const myIssuesBtn = page.getByTestId('filter-my-issues');
		await myIssuesBtn.click();

		await expect.element(page.getByTestId('my-issues-picker')).toBeVisible();
		await expect.element(page.getByTestId('filter-overlay')).not.toBeVisible();

		await page.getByTestId('identity-option-user-uuid-123').click();
		await expect.element(page.getByTestId('my-issues-picker')).not.toBeVisible();
		expect(filter.filter.assignee).toBe('user-uuid-123');

		// Clicking My Issues again toggles it off immediately without opening any overlay.
		await myIssuesBtn.click();
		expect(filter.filter.assignee).toBeUndefined();
		await expect.element(page.getByTestId('my-issues-picker')).not.toBeVisible();
		await expect.element(page.getByTestId('filter-overlay')).not.toBeVisible();
	});

	it('prevents conflicting completion and exact status choices', async () => {
		render(FilterBar);
		await page.getByTestId('filter-trigger').click();
		await page.getByRole('combobox', { name: 'Completion' }).selectOptions('closed');
		expect(filter.filter).toEqual({ statusCategory: 'closed' });
		await page.getByRole('combobox', { name: 'Status', exact: true }).selectOptions('open');
		expect(filter.filter).toEqual({ status: 'open' });
		// Re-open Filters after outside interaction with Status in the primary bar.
		if (!page.getByTestId('filter-overlay').element().matches(':popover-open')) {
			await page.getByTestId('filter-trigger').click();
		}
		await page.getByRole('combobox', { name: 'Completion' }).selectOptions('closed');
		expect(filter.filter).toEqual({ statusCategory: 'closed' });
	});

	it('accepts multi-word searches while typing', async () => {
		render(FilterBar);
		await page.getByRole('searchbox', { name: 'Search', exact: true }).click();
		await userEvent.keyboard('login redirect');
		expect(filter.filter.q).toBe('login redirect');
	});

	it('only exposes supported graph criteria while preserving graph grouping', async () => {
		stores.view.view = 'graph';
		filter.set({ assignee: 'user-uuid-123', statusCategory: 'closed' });
		render(FilterBar, { compact: true });
		await page.getByTestId('filter-trigger').click();
		expect(page.getByTestId('assignee-filter-trigger').elements()).toHaveLength(0);
		expect(page.getByRole('combobox', { name: 'Completion' }).elements()).toHaveLength(0);
		await expect.element(page.getByRole('combobox', { name: 'Sprint', exact: true })).toBeVisible();
		await expect.element(page.getByRole('combobox', { name: 'Group by' })).toBeVisible();
		expect(page.getByRole('group', { name: 'Applied filters' }).elements()).toHaveLength(0);
	});

	it('clears all criteria without changing the chosen presentation', async () => {
		filter.set({ q: 'Login', assignee: 'user-uuid-123', groupBy: 'sprint' });
		render(FilterBar);
		await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
		expect(filter.filter).toEqual({ groupBy: 'sprint' });
		await expect.element(page.getByRole('combobox', { name: 'Group by' })).toHaveValue('sprint');
	});

	it('exposes and removes URL date filters and retains stale values without hiding their effect', async () => {
		filter.parse(
			new URLSearchParams(
				'created_from=2026-12-01&created_to=2026-12-03&updated_from=2026-12-02&type=removed-type'
			)
		);
		render(FilterBar);
		await page.getByRole('button', { name: /Remove filter: Created:/ }).click();
		expect(filter.filter.creationDate).toBeUndefined();
		expect(filter.filter.updatedDate).toEqual({ from: '2026-12-02' });
		await expect
			.element(page.getByRole('button', { name: 'Remove filter: Type: removed-type', exact: true }))
			.toBeVisible();
	});

	it.each([
		{ width: 360, height: 800 },
		{ width: 390, height: 844 }
	])(
		'enforces >=44px mobile touch targets, >=16px inputs, and zero overflow at $widthx$height',
		async ({ width, height }) => {
			await page.viewport(width, height);
			render(FilterBar);

			const root = page.getByTestId('workspace-filters').element();
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const searchInput = page.getByRole('searchbox', { name: 'Search', exact: true }).element();
			expect(Number.parseFloat(getComputedStyle(searchInput).fontSize)).toBeGreaterThanOrEqual(16);
			expect(searchInput.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(
				page.getByTestId('filter-trigger').element().getBoundingClientRect().height
			).toBeGreaterThanOrEqual(44);
			expect(
				page.getByTestId('filter-my-issues').element().getBoundingClientRect().height
			).toBeGreaterThanOrEqual(44);

			// Open mobile Filters bottom sheet and expand Assignee list.
			await page.getByTestId('filter-trigger').click();
			await expect.element(page.getByTestId('filter-overlay')).toBeVisible();
			const closeBtn = page.getByTestId('filter-overlay-close').element().getBoundingClientRect();
			expect(closeBtn.width).toBeGreaterThanOrEqual(44);
			expect(closeBtn.height).toBeGreaterThanOrEqual(44);

			const assigneeTrigger = page.getByTestId('assignee-filter-trigger');
			expect(assigneeTrigger.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			await assigneeTrigger.click();
			await expect.element(page.getByTestId('assignee-filter-popover')).toBeVisible();

			const assigneeSearch = page.getByTestId('assignee-search-input').element();
			expect(Number.parseFloat(getComputedStyle(assigneeSearch).fontSize)).toBeGreaterThanOrEqual(
				16
			);
			expect(assigneeSearch.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

			const unassignedRow = page.getByTestId('assignee-option-unassigned').element();
			expect(unassignedRow.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

			const meBtn = page.getByTestId('assignee-set-me-user-uuid-123').element();
			expect(meBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(meBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);

			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
		}
	);

	it.each([
		{ width: 212, dark: false, locale: 'es' as const, compact: true },
		{ width: 320, dark: false, locale: 'en' as const, compact: false },
		{ width: 360, dark: false, locale: 'en' as const, compact: false },
		{ width: 390, dark: true, locale: 'es' as const, compact: false },
		{ width: 768, dark: false, locale: 'es' as const, compact: false },
		{ width: 1440, dark: true, locale: 'en' as const, compact: false }
	])(
		'fits $width px with localized copy, keyboard controls and active filters',
		async ({ width, dark, locale, compact }) => {
			await page.viewport(width, 1000);
			document.documentElement.classList.toggle('dark', dark);
			document.body.style.backgroundColor = 'var(--background)';
			i18n.locale = locale;
			filter.set({
				q: 'A-long-unbreakable-query-that-must-remain-readable-without-clipping',
				assignee: 'user-uuid-123'
			});
			render(FilterBar, { compact });
			const root = page.getByTestId('workspace-filters');
			const summary = root.element().querySelector<HTMLButtonElement>('button[aria-expanded]');
			if (!summary) throw new Error('Filter disclosure missing');
			summary.focus();
			await userEvent.keyboard('{Enter}');
			await expect.element(page.getByTestId('filter-overlay')).toBeVisible();
			await expect.element(page.getByTestId('assignee-filter-trigger')).toBeVisible();
			expect(root.element().scrollWidth).toBeLessThanOrEqual(root.element().clientWidth);
			const results = await axe.run(root.element(), { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
			await root.screenshot({ path: 'audits/filters-' + width + '.png' });
		}
	);
});
