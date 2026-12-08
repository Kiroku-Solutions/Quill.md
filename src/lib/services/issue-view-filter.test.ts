import { describe, expect, it } from 'vitest';
import {
	createFilterStore,
	getSelectedAssignees,
	UNASSIGNED_ASSIGNEE
} from '$lib/state/filter.svelte';
import type { LoadedIssue, Status } from '$lib/types';
import { matchesIssueViewFilter } from './issue-view-filter';

function makeIssue(
	overrides: { id?: string; assignee?: string | null; status?: string } = {}
): LoadedIssue {
	return {
		sourcePath: `.quill.md/issues/${overrides.id ?? '42'}.md`,
		issue: {
			id: overrides.id ?? '42',
			fields: {
				title: 'Update dates',
				author: 'jane',
				creationDate: '2026-10-20',
				updatedDate: '2026-10-20',
				issueType: 'task',
				status: overrides.status ?? 'In review',
				assignee: overrides.assignee !== undefined ? overrides.assignee : 'jane',
				labels: [],
				relations: [],
				startDate: null,
				endDate: null,
				duration: null,
				sprintId: null,
				estimate: null
			},
			sections: [],
			customFields: {},
			integrityHash: null,
			integrityWarning: false
		}
	};
}

it('matches legacy status names and assignees against the workspace filters', () => {
	const statuses: Status[] = [
		{ id: 'review', name: 'In review', color: '#9a6e38', category: 'doing' }
	];
	const item = makeIssue();
	expect(matchesIssueViewFilter(item, { status: 'review', assignee: 'jane' }, statuses)).toBe(true);
	expect(matchesIssueViewFilter(item, { status: 'review', assignee: 'leo' }, statuses)).toBe(false);
	expect(matchesIssueViewFilter(item, { statusCategory: 'closed' }, statuses)).toBe(false);
	expect(matchesIssueViewFilter(item, { q: '#42' }, statuses)).toBe(true);
	expect(matchesIssueViewFilter(item, { q: '#' }, statuses)).toBe(false);
});

describe('matchesIssueViewFilter — exhaustive assignee matching', () => {
	const statuses: Status[] = [
		{ id: 'review', name: 'In review', color: '#9a6e38', category: 'doing' }
	];
	const janeIssue = makeIssue({ id: '1', assignee: 'jane' });
	const leoIssue = makeIssue({ id: '2', assignee: 'leo' });
	const nullAssigneeIssue = makeIssue({ id: '3', assignee: null });
	const blankAssigneeIssue = makeIssue({ id: '4', assignee: '   ' });

	it('matches single assignee filter', () => {
		expect(matchesIssueViewFilter(janeIssue, { assignee: 'jane' }, statuses)).toBe(true);
		expect(matchesIssueViewFilter(leoIssue, { assignee: 'jane' }, statuses)).toBe(false);
		expect(matchesIssueViewFilter(nullAssigneeIssue, { assignee: 'jane' }, statuses)).toBe(false);
	});

	it('matches multi-assignee OR filter', () => {
		const filter = { assignees: ['jane', 'leo'] };
		expect(matchesIssueViewFilter(janeIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(leoIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(nullAssigneeIssue, filter, statuses)).toBe(false);
		expect(matchesIssueViewFilter(makeIssue({ id: '5', assignee: 'sam' }), filter, statuses)).toBe(
			false
		);
	});

	it('matches UNASSIGNED_ASSIGNEE for null, empty, and whitespace assignees', () => {
		const filter = { assignee: UNASSIGNED_ASSIGNEE };
		expect(matchesIssueViewFilter(nullAssigneeIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(makeIssue({ id: '6', assignee: '' }), filter, statuses)).toBe(
			true
		);
		expect(matchesIssueViewFilter(blankAssigneeIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(janeIssue, filter, statuses)).toBe(false);
	});

	it('matches combined UNASSIGNED_ASSIGNEE and named user filter', () => {
		const filter = { assignees: [UNASSIGNED_ASSIGNEE, 'leo'] };
		expect(matchesIssueViewFilter(nullAssigneeIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(blankAssigneeIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(leoIssue, filter, statuses)).toBe(true);
		expect(matchesIssueViewFilter(janeIssue, filter, statuses)).toBe(false);
	});

	it('normalizes assignees in FilterStore and round-trips via serialize/parse', () => {
		const originalWindow = (globalThis as { window?: unknown }).window;
		(globalThis as { window?: unknown }).window = globalThis;
		try {
			const store = createFilterStore();
			// Single entry normalizes to `assignee` for backwards compatibility
			store.set({ assignees: [' jane ', 'jane', ''] });
			expect(store.filter).toEqual({ assignee: 'jane' });
			expect(getSelectedAssignees(store.filter)).toEqual(['jane']);

			// Multiple entries store in `assignees` and clear `assignee`
			store.set({ assignees: [UNASSIGNED_ASSIGNEE, 'jane', 'leo'] });
			expect(store.filter).toEqual({ assignees: [UNASSIGNED_ASSIGNEE, 'jane', 'leo'] });
			expect(getSelectedAssignees(store.filter)).toEqual([UNASSIGNED_ASSIGNEE, 'jane', 'leo']);

			// Round-trip through URLSearchParams
			const params = store.serialize();
			expect(params.get('assignees')).toBe(`${UNASSIGNED_ASSIGNEE},jane,leo`);
			expect(params.has('assignee')).toBe(false);

			const restored = createFilterStore();
			restored.parse(params);
			expect(restored.filter).toEqual(store.filter);

			// Passing scalar `assignee` clears `assignees`
			store.set({ assignee: 'leo' });
			expect(store.filter).toEqual({ assignee: 'leo' });

			// Empty `assignees` clears both
			store.set({ assignees: [] });
			expect(store.filter).toEqual({});
		} finally {
			(globalThis as { window?: unknown }).window = originalWindow;
		}
	});
});
