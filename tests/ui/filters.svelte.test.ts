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
			users: [{ id: 'user-uuid-123', name: 'Camilo' }]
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
			]
		])
	}
};
vi.mock('$lib/state', () => ({ getStores: () => stores }));

describe('Workspace filters', () => {
	beforeEach(() => {
		filter.clear();
		stores.view.view = 'kanban';
		i18n.locale = 'en';
	});
	afterEach(async () => {
		document.documentElement.classList.remove('dark');
		document.body.style.removeProperty('background-color');
		i18n.locale = 'en';
		await page.viewport(1440, 900);
	});

	it('starts with search and status, with accurate defaults and optional criteria hidden', async () => {
		render(FilterBar);
		await expect
			.element(page.getByRole('searchbox', { name: 'Search', exact: true }))
			.toBeVisible();
		await expect
			.element(page.getByRole('combobox', { name: 'Status', exact: true }))
			.toHaveValue('');
		expect(page.getByRole('combobox', { name: 'Assignee', exact: true }).elements()).toHaveLength(
			0
		);
		await page.getByText('Filters', { exact: true }).click();
		await expect.element(page.getByRole('combobox', { name: 'Completion' })).toHaveValue('');
		expect(filter.filter).toEqual({});
	});

	it('selects human-readable names and keeps applied criteria visible after closing the panel', async () => {
		render(FilterBar);
		const toggle = page.getByRole('button', { name: /^Filters/ });
		await toggle.click();
		await expect
			.element(page.getByRole('option', { name: 'Camilo', exact: true }))
			.toBeInTheDocument();
		await page.getByRole('combobox', { name: 'Assignee' }).selectOptions('user-uuid-123');
		await page
			.getByRole('combobox', { name: 'Sprint', exact: true })
			.selectOptions('sprint-uuid-123');
		await toggle.click();
		expect(filter.filter).toEqual({ assignee: 'user-uuid-123', sprintId: 'sprint-uuid-123' });
		await expect
			.element(page.getByRole('button', { name: 'Remove filter: Assignee: Camilo', exact: true }))
			.toBeVisible();
		await page
			.getByRole('button', { name: 'Remove filter: Sprint: Sprint 10', exact: true })
			.click();
		expect(filter.filter).toEqual({ assignee: 'user-uuid-123' });
	});

	it('prevents conflicting completion and exact status choices', async () => {
		render(FilterBar);
		await page.getByText('Filters', { exact: true }).click();
		await page.getByRole('combobox', { name: 'Completion' }).selectOptions('closed');
		expect(filter.filter).toEqual({ statusCategory: 'closed' });
		await page.getByRole('combobox', { name: 'Status', exact: true }).selectOptions('open');
		expect(filter.filter).toEqual({ status: 'open' });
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
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		expect(page.getByRole('combobox', { name: 'Assignee' }).elements()).toHaveLength(0);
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
		{ width: 320, dark: false, locale: 'en' as const, compact: false },
		{ width: 390, dark: true, locale: 'es' as const, compact: false },
		{ width: 768, dark: false, locale: 'es' as const, compact: false },
		{ width: 1440, dark: true, locale: 'en' as const, compact: false },
		{ width: 212, dark: false, locale: 'es' as const, compact: true }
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
			await expect
				.element(page.getByRole('combobox', { name: locale === 'es' ? 'Asignado a' : 'Assignee' }))
				.toBeVisible();
			expect(root.element().scrollWidth).toBeLessThanOrEqual(root.element().clientWidth);
			const results = await axe.run(root.element(), { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);
			await root.screenshot({ path: 'audits/filters-' + width + '.png' });
		}
	);
});
