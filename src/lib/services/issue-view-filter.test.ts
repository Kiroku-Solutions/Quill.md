import { expect, it } from 'vitest';
import type { LoadedIssue, Status } from '$lib/types';
import { matchesIssueViewFilter } from './issue-view-filter';

it('matches legacy status names and assignees against the workspace filters', () => {
	const statuses: Status[] = [
		{ id: 'review', name: 'In review', color: '#9a6e38', category: 'doing' }
	];
	const item: LoadedIssue = {
		sourcePath: '.quill.md/issues/42.md',
		issue: {
			id: '42',
			fields: {
				title: 'Update dates',
				author: 'jane',
				creationDate: '2026-10-20',
				updatedDate: '2026-10-20',
				issueType: 'task',
				status: 'In review',
				assignee: 'jane',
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
	expect(matchesIssueViewFilter(item, { status: 'review', assignee: 'jane' }, statuses)).toBe(true);
	expect(matchesIssueViewFilter(item, { status: 'review', assignee: 'leo' }, statuses)).toBe(false);
	expect(matchesIssueViewFilter(item, { statusCategory: 'closed' }, statuses)).toBe(false);
	expect(matchesIssueViewFilter(item, { q: '#42' }, statuses)).toBe(true);
	expect(matchesIssueViewFilter(item, { q: '#' }, statuses)).toBe(false);
});
