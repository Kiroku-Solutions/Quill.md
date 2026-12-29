import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import GanttView from '../../src/lib/components/GanttView.svelte';

const open = vi.fn();
const longId = 'f66113dd-0dd7-4a35-8aa3-05851a8c0364';
const issues = Array.from({ length: 10 }, (_, index) => ({
	issue: {
		id: index === 8 ? longId : String(index + 1),
		fields: {
			title: index === 9 ? 'Needs an end date' : 'Scheduled item ' + index,
			issueType: index < 5 ? 'task' : 'bug',
			startDate: '2026-12-0' + ((index % 6) + 1),
			duration: index === 9 ? null : 2,
			status: 'open',
			relations: [] as Array<{ type: string; id: string }>
		},
		sections: []
	}
}));
vi.mock('$lib/state', () => ({
	getStores: () => ({
		issues: { byId: new Map(issues.map((row) => [row.issue.id, row])) },
		templates: { byType: new Map() },
		editor: { open },
		filter: { filter: {} },
		config: { config: { statuses: [], gantt: { group_by: 'issue_type' } } }
	}),
	brandIssueId: (id: string) => id
}));

describe('Gantt timeline', () => {
	it('places every scheduled item in a distinct row inside the chart', async () => {
		render(GanttView);
		const chart = document.querySelector<SVGSVGElement>('svg[aria-roledescription]')!;
		const bars = [...chart.querySelectorAll<SVGRectElement>('[role="button"] > rect')];
		expect(bars).toHaveLength(9);
		expect(new Set(bars.map((bar) => bar.y.baseVal.value)).size).toBe(9);
		expect(
			Math.max(...bars.map((bar) => bar.getBBox().y + bar.getBBox().height))
		).toBeLessThanOrEqual(chart.height.baseVal.value);
		expect(chart.textContent).toContain('bug');
		expect(chart.textContent).toContain('task');
	});

	it.each([320, 390, 768, 1440])(
		'separates ticks and fits the viewport at %i px',
		async (width) => {
			await page.viewport(width, 800);
			render(GanttView);
			const ticks = [
				...document.querySelectorAll<SVGTextElement>('[data-testid="gantt-ruler"] text')
			];
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(ticks.length).toBeGreaterThan(1);
			for (let i = 1; i < ticks.length; i++) {
				const previous = ticks[i - 1].getBBox();
				expect(ticks[i].getBBox().x).toBeGreaterThan(previous.x + previous.width);
			}
		}
	);

	it('opens the scheduled item from the keyboard and the textual table', async () => {
		render(GanttView);
		const bar = document.querySelector<SVGGElement>('svg [role="button"]')!;
		bar.focus();
		bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(open).toHaveBeenCalledWith('1');
		open.mockClear();
		document.querySelector('details')!.open = true;
		document.querySelector<HTMLButtonElement>('tbody button')!.click();
		expect(open).toHaveBeenCalledWith('1');
	});

	it('displays a basic ID instead of UUID while still opening the item by its underlying ID', async () => {
		await page.viewport(1440, 800);
		render(GanttView);
		const issue = page.getByRole('button', { name: 'Item 9: Scheduled item 8' });
		await expect.element(issue).toHaveTextContent('Scheduled item 8');
		await expect.element(issue.getByText(/f66113dd/)).not.toBeInTheDocument();
		await expect.element(issue.getByText('Scheduled item 8', { exact: true })).toBeVisible();
		await issue.click();
		expect(open).toHaveBeenCalledWith(longId);
	});

	it('shows a start-only issue in the fallback without giving it a timeline bar', async () => {
		render(GanttView);
		expect(document.querySelector('svg[aria-roledescription]')?.textContent).not.toContain(
			'Needs an end date'
		);
		document.querySelector('details')!.open = true;
		await expect.element(page.getByRole('button', { name: 'Needs an end date' })).toBeVisible();
	});

	it('zooms only the time scale, navigates later dates and fits the schedule again', async () => {
		await page.viewport(390, 800);
		render(GanttView);
		const region = page.getByRole('region', { name: 'Timeline navigation' }).element();
		const chart = region.querySelector<SVGSVGElement>('svg[aria-roledescription]')!;
		await expect.poll(() => chart.width.baseVal.value).toBe(region.clientWidth);
		const originalWidth = chart.width.baseVal.value;
		const originalHeight = chart.height.baseVal.value;
		await page.getByRole('button', { name: 'Zoom in' }).click();
		await expect.poll(() => chart.width.baseVal.value).toBeGreaterThan(originalWidth);
		expect(chart.height.baseVal.value).toBe(originalHeight);
		const zoomPosition = region.scrollLeft;
		await page.getByRole('button', { name: 'Later dates' }).click();
		await expect.poll(() => region.scrollLeft).toBeGreaterThan(zoomPosition);
		await page.getByRole('button', { name: 'Fit schedule' }).click();
		await expect.poll(() => chart.width.baseVal.value).toBe(originalWidth);
		expect(region.scrollLeft).toBe(0);
	});

	it('does not render dependency markers or connector paths even when issues have blocks/depends_on relations', async () => {
		const prev0 = issues[0].issue.fields.relations;
		const prev1 = issues[1].issue.fields.relations;
		issues[0].issue.fields.relations = [{ type: 'blocks', id: '2' }];
		issues[1].issue.fields.relations = [{ type: 'depends_on', id: '1' }];
		try {
			render(GanttView);
			const chart = document.querySelector<SVGSVGElement>('svg[aria-roledescription]')!;
			expect(chart.querySelectorAll('[role="button"] > rect')).toHaveLength(9);
			expect(chart.querySelectorAll('marker')).toHaveLength(0);
			expect(chart.querySelectorAll('path')).toHaveLength(0);
		} finally {
			issues[0].issue.fields.relations = prev0;
			issues[1].issue.fields.relations = prev1;
		}
	});
});
