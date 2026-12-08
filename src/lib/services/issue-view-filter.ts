import {
	getSelectedAssignees,
	UNASSIGNED_ASSIGNEE,
	type FilterState
} from '$lib/state/filter.svelte';
import type { LoadedIssue, Status } from '$lib/types';

export function findIssueStatus(
	statuses: readonly Status[] | undefined,
	value: string
): Status | undefined {
	return (
		statuses?.find((entry) => entry.id === value) ?? statuses?.find((entry) => entry.name === value)
	);
}

export function matchesIssueViewFilter(
	{ issue }: LoadedIssue,
	filter: FilterState,
	statuses: readonly Status[] | undefined
): boolean {
	const fields = issue.fields;
	const status = findIssueStatus(statuses, fields.status);
	if (filter.status) {
		const selected = findIssueStatus(statuses, filter.status);
		if ((status?.id ?? fields.status) !== (selected?.id ?? filter.status)) return false;
	}
	if (statuses && filter.statusCategory && filter.statusCategory !== 'all') {
		const closed = status?.category === 'done' || status?.category === 'cancelled';
		if (closed !== (filter.statusCategory === 'closed')) return false;
	}
	if (filter.type && fields.issueType !== filter.type) return false;
	const selectedAssignees = getSelectedAssignees(filter);
	if (selectedAssignees.length > 0) {
		const issueAssignee = fields.assignee?.trim() ?? '';
		const matched = selectedAssignees.some((selected) =>
			selected === UNASSIGNED_ASSIGNEE ? issueAssignee === '' : issueAssignee === selected
		);
		if (!matched) return false;
	}
	if (
		filter.sprintId &&
		fields.sprintId !== filter.sprintId &&
		!fields.relations.some((relation) => relation.id === filter.sprintId)
	)
		return false;

	const query = filter.q?.toLowerCase();
	const idQuery = query?.replace(/^#/, '').replace(/…$/, '') ?? '';
	return (
		!query ||
		(idQuery !== '' && issue.id.toLowerCase().includes(idQuery)) ||
		fields.title.toLowerCase().includes(query) ||
		issue.sections.some((section) => section.markdown.toLowerCase().includes(query))
	);
}
