import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { AdapterNotFoundError } from '../../../src/lib/adapters/errors.ts';
import { loadConfig } from '../../../src/lib/services/config-loader.ts';
import { loadIssues } from '../../../src/lib/services/issue-loader.ts';
import { buildDefaultIssue, issuePath } from '../../../src/lib/services/issue-saver.ts';
import { ISSUE_TRASH_DIRECTORY, moveIssueToTrash } from '../../../src/lib/services/issue-trash.ts';
import { parseIssueFile } from '../../../src/lib/services/parser.ts';
import { serializeIssue } from '../../../src/lib/services/serializer.ts';
import { loadTemplates } from '../../../src/lib/services/template-loader.ts';
import { validateIssue } from '../../../src/lib/services/validator.ts';
import { SYSTEM_FRONTMATTER_KEY_ORDER, FIELD_TO_YAML } from '../../../src/lib/types/issue.ts';
import type {
	FrontmatterValue,
	Issue,
	LoadedIssue,
	Template
} from '../../../src/lib/types/index.ts';
import {
	buildBasicIdMap,
	formatBasicIssueId,
	sortByBasicIssueId
} from '../../../src/lib/ui/issue-id.ts';
import {
	callWorkspace,
	projectDirSchema,
	revisionOf,
	WorkspaceError,
	type WorkspaceContext
} from '../workspace.ts';

const nonempty = z.string().trim().min(1);
const cursor = z.number().int().nonnegative().default(0);
const limit = z.number().int().min(1).max(100).default(25);
const revision = z.string().regex(/^sha256:[0-9a-f]{64}$/);
const reference = nonempty.describe('Canonical issue ID or unambiguous display ID (e.g. #0042).');
const date = z.string().date().nullable();
const relations = z.array(
	z
		.object({
			type: z.enum(['parent', 'child', 'blocks', 'depends_on', 'relates_to']),
			id: reference
		})
		.strict()
);
const yamlValue: z.ZodType<FrontmatterValue> = z.lazy(() =>
	z.union([
		z.string(),
		z.number().finite(),
		z.boolean(),
		z.null(),
		z.array(yamlValue),
		z.record(yamlValue)
	])
);
const systemKeys = new Set<string>([
	...SYSTEM_FRONTMATTER_KEY_ORDER,
	...Object.keys(FIELD_TO_YAML)
]);
const patchFields = {
	status: nonempty.optional(),
	assignee: nonempty.nullable().optional(),
	labels: z.array(nonempty).optional(),
	relations: relations.optional(),
	startDate: date.optional(),
	endDate: date.optional(),
	duration: z.number().nonnegative().nullable().optional(),
	sprintId: reference.nullable().optional(),
	estimate: z.number().nonnegative().nullable().optional(),
	sections: z.record(z.string()).optional(),
	customFields: z.record(yamlValue).optional()
};
type Patch = z.infer<z.ZodObject<typeof patchFields>>;

const summarySchema = {
	id: z.string(),
	displayId: z.string(),
	title: z.string(),
	issueType: z.string(),
	status: z.string(),
	assignee: z.string().nullable(),
	labels: z.array(z.string()),
	sprintId: z.string().nullable(),
	updatedDate: z.string(),
	startDate: z.string().nullable(),
	endDate: z.string().nullable(),
	estimate: z.number().nullable(),
	path: z.string(),
	integrityWarning: z.boolean()
};
const savedSchema = { ...summarySchema, revision };
const paginationSchema = { total: z.number().int(), nextCursor: z.number().int().nullable() };
const summary = z.object(summarySchema);
const trashed = { id: z.string(), trashPath: z.string(), revision };

const annotations = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: true
};
const mutation = { ...annotations, readOnlyHint: false, idempotentHint: false };
const destructive = { ...mutation, destructiveHint: true };

function summarize({ issue, sourcePath }: LoadedIssue, displayIds: ReadonlyMap<string, string>) {
	const {
		title,
		issueType,
		status,
		assignee,
		labels,
		sprintId,
		updatedDate,
		startDate,
		endDate,
		estimate
	} = issue.fields;
	return {
		id: issue.id,
		displayId: displayIds.get(issue.id) ?? issue.id,
		title,
		issueType,
		status,
		assignee,
		labels,
		sprintId,
		updatedDate,
		startDate,
		endDate,
		estimate,
		path: sourcePath,
		integrityWarning: issue.integrityWarning
	};
}

async function readBoard(workspace: WorkspaceContext) {
	const config = await loadConfig(workspace.adapter).catch((error: unknown) => {
		if (error instanceof Error && error.cause instanceof AdapterNotFoundError)
			throw new WorkspaceError(
				'NOT_INITIALIZED',
				'The workspace has no config. Use quill_list_presets to choose a preset.'
			);
		throw error;
	});
	const issues = await loadIssues(workspace.adapter, undefined, { tolerateDirectoryErrors: false });
	return { config, issues, displayIds: buildBasicIdMap(issues) };
}

function findIssue(issues: readonly LoadedIssue[], ids: ReadonlyMap<string, string>, ref: string) {
	const displayReference = ref.startsWith('#');
	const exact = displayReference ? [] : issues.filter(({ issue }) => issue.id === ref);
	const display = ref.replace(/^#/, '');
	const displayCandidates = issues.filter(({ issue }) => {
		const id = ids.get(issue.id);
		return id === display || (!!id && /^\d+$/.test(id) && id.padStart(4, '0') === display);
	});
	const matches = exact.length > 0 ? exact : displayCandidates;
	if (matches.length > 1)
		throw new WorkspaceError(
			'AMBIGUOUS_ISSUE',
			'Use the canonical ID of an unambiguous issue.',
			matches.map(({ issue, sourcePath }) => ({ id: issue.id, path: sourcePath }))
		);
	if (!matches[0])
		throw new WorkspaceError(
			'ISSUE_NOT_FOUND',
			`Issue "${ref}" was not found. Use quill_list_issues to find its ID.`
		);
	return matches[0];
}

async function currentIssue(
	workspace: WorkspaceContext,
	selected: LoadedIssue,
	expectedRevision?: string
) {
	const markdown = await workspace.adapter.readTextFile(selected.sourcePath);
	const actualRevision = await revisionOf(markdown);
	if (expectedRevision !== undefined && actualRevision !== expectedRevision)
		throw new WorkspaceError(
			'REVISION_CONFLICT',
			'The issue changed. Read it again before updating.',
			{ revision: actualRevision }
		);
	const loaded = await parseIssueFile(markdown, selected.sourcePath);
	if (loaded.issue.id !== selected.issue.id)
		throw new WorkspaceError(
			'REVISION_CONFLICT',
			'The file now contains a different issue. List the issues again.'
		);
	return { loaded, markdown, revision: actualRevision };
}

function applyPatch(
	issue: Issue,
	patch: Patch,
	template: Template | undefined,
	board: Awaited<ReturnType<typeof readBoard>>
) {
	const { sections, customFields, relations: links, sprintId, ...fields } = patch;
	Object.assign(issue.fields, fields);
	if (fields.assignee && !board.config.users.some((user) => user.id === fields.assignee))
		throw new WorkspaceError(
			'VALIDATION_FAILED',
			'Unknown assignee. Use an ID from quill_get_project.'
		);
	if (fields.labels?.some((label) => !board.config.labels.some((entry) => entry.id === label)))
		throw new WorkspaceError('VALIDATION_FAILED', 'Unknown label. Use IDs from quill_get_project.');
	if (links)
		issue.fields.relations = links.map((link) => ({
			...link,
			id: findIssue(board.issues, board.displayIds, link.id).issue.id
		}));
	if (sprintId !== undefined) {
		const sprint =
			sprintId === null ? null : findIssue(board.issues, board.displayIds, sprintId).issue;
		if (sprint && (sprint.fields.issueType !== 'sprint' || sprint.id === issue.id))
			throw new WorkspaceError(
				'VALIDATION_FAILED',
				'sprintId must reference a different issue of type sprint.'
			);
		issue.fields.sprintId = sprint?.id ?? null;
	}
	for (const [key, value] of Object.entries(customFields ?? {})) {
		if (systemKeys.has(key) || ['__proto__', 'constructor', 'prototype'].includes(key))
			throw new WorkspaceError('VALIDATION_FAILED', `"${key}" cannot be set as a custom field.`);
		issue.customFields[key] = value;
	}
	for (const [key, markdown] of Object.entries(sections ?? {})) {
		const name =
			template?.sections.find((section) => section.key === key || section.name === key)?.name ??
			key;
		if (!name.trim() || /[\r\n]/.test(name) || /^<!--\s*\[SECTION_(?:START|END):/m.test(markdown))
			throw new WorkspaceError(
				'VALIDATION_FAILED',
				'Section names and content cannot break the issue section format.'
			);
		const existing = issue.sections.find((section) => section.name === name);
		if (existing) existing.markdown = markdown;
		else issue.sections.push({ name, markdown });
	}
}

async function writeIssue(
	workspace: WorkspaceContext,
	issue: Issue,
	{ config, issues }: Awaited<ReturnType<typeof readBoard>>,
	templates: Template[],
	previous?: Awaited<ReturnType<typeof currentIssue>>
) {
	const result = validateIssue(issue, {
		config,
		templates,
		allIssues: [...issues.filter((row) => row.issue.id !== issue.id).map((row) => row.issue), issue]
	});
	if (!result.ok)
		throw new WorkspaceError(
			'VALIDATION_FAILED',
			'The issue failed Quill validation.',
			result.errors
		);
	const path = issuePath(issue, config);
	const text = await serializeIssue(issue);
	const loaded = await parseIssueFile(text, path);
	const source = previous?.loaded.sourcePath;
	if (previous) await currentIssue(workspace, previous.loaded, previous.revision);
	if (source === path) {
		await workspace.adapter.writeTextFile(path, text);
	} else {
		await workspace.createTextFile(path, text);
		if (source && previous) {
			try {
				await currentIssue(workspace, previous.loaded, previous.revision);
				await workspace.adapter.removeFile(source);
			} catch (error) {
				await workspace.adapter.removeFile(path);
				throw error;
			}
		}
	}
	const ids = buildBasicIdMap([...issues.filter((row) => row.issue.id !== issue.id), loaded]);
	return { ...summarize(loaded, ids), revision: await revisionOf(text) };
}

export function registerIssueTools(server: McpServer, workspace: WorkspaceContext) {
	server.registerTool(
		'quill_list_issues',
		{
			description:
				'Search and filter issue summaries in display ID order. Request the next cursor to continue.',
			inputSchema: {
				q: z.string().optional(),
				issueType: nonempty.optional(),
				status: nonempty.optional(),
				assignee: nonempty.nullable().optional(),
				label: nonempty.optional(),
				sprintId: reference.optional(),
				cursor,
				limit,
				projectDir: projectDirSchema
			},
			outputSchema: { issues: z.array(summary), ...paginationSchema },
			annotations
		},
		({ q, issueType, status, assignee, label, sprintId, cursor, limit, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const { issues, displayIds } = await readBoard(workspace);
				const needle = q?.trim().toLowerCase();
				const idNeedle = needle?.replace(/^#/, '');
				const sprint =
					sprintId === undefined ? undefined : findIssue(issues, displayIds, sprintId).issue;
				const sprintMembers = new Set(sprint?.fields.relations.map((link) => link.id));
				const filtered = sortByBasicIssueId(
					issues.filter(({ issue }) => {
						const fields = issue.fields;
						return (
							(!issueType || fields.issueType === issueType) &&
							(!status || fields.status === status) &&
							(assignee === undefined || fields.assignee === assignee) &&
							(!label || fields.labels.includes(label)) &&
							(!sprint ||
								fields.sprintId === sprint.id ||
								fields.relations.some((link) => link.id === sprint.id) ||
								sprintMembers.has(issue.id)) &&
							(!needle ||
								fields.title.toLowerCase().includes(needle) ||
								(idNeedle &&
									(issue.id.toLowerCase().includes(idNeedle) ||
										formatBasicIssueId(issue.id, displayIds, true)
											.toLowerCase()
											.includes(idNeedle))) ||
								issue.sections.some((section) => section.markdown.toLowerCase().includes(needle)))
						);
					}),
					displayIds
				);
				return {
					issues: filtered.slice(cursor, cursor + limit).map((row) => summarize(row, displayIds)),
					total: filtered.length,
					nextCursor: cursor + limit < filtered.length ? cursor + limit : null
				};
			})
	);

	server.registerTool(
		'quill_read_issue',
		{
			description:
				'Read one issue by canonical or display ID. Pass its revision to update or trash it.',
			inputSchema: { issueId: reference, projectDir: projectDirSchema },
			outputSchema: {
				...savedSchema,
				fields: z.record(yamlValue),
				sections: z.array(z.object({ name: z.string(), markdown: z.string() })),
				customFields: z.record(yamlValue),
				markdown: z.string()
			},
			annotations
		},
		({ issueId, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const { issues, displayIds } = await readBoard(workspace);
				const { loaded, markdown, revision } = await currentIssue(
					workspace,
					findIssue(issues, displayIds, issueId)
				);
				return {
					...summarize(loaded, displayIds),
					revision,
					fields: loaded.issue.fields,
					sections: loaded.issue.sections,
					customFields: loaded.issue.customFields,
					markdown
				};
			})
	);

	server.registerTool(
		'quill_create_issue',
		{
			description:
				'Create a validated issue. Discover statuses, template section keys, users and labels with quill_get_project.',
			inputSchema: {
				title_text: nonempty,
				issueType: nonempty,
				author: nonempty.optional(),
				...patchFields,
				projectDir: projectDirSchema
			},
			outputSchema: savedSchema,
			annotations: mutation
		},
		({ title_text, issueType, author, projectDir, ...patch }) =>
			callWorkspace(workspace, projectDir, async () => {
				const board = await readBoard(workspace);
				const templates = await loadTemplates(workspace.adapter);
				const template = templates.find((entry) => entry.id === issueType);
				const issue = buildDefaultIssue({
					title: title_text,
					issueType,
					author: author ?? 'AI Agent (MCP)',
					status: template?.default_status ?? board.config.default_status
				});
				applyPatch(issue, patch, template, board);
				return writeIssue(workspace, issue, board, templates);
			})
	);

	server.registerTool(
		'quill_update_issue',
		{
			description:
				'Edit an issue, transition its status or assign it to a user or sprint. Omitted fields are preserved; null clears nullable fields. A supplied relations or labels array replaces that field.',
			inputSchema: {
				issueId: reference,
				expectedRevision: revision,
				patch: z.object({ title: nonempty.optional(), ...patchFields }).strict(),
				projectDir: projectDirSchema
			},
			outputSchema: savedSchema,
			annotations: destructive
		},
		({ issueId, expectedRevision, patch, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const board = await readBoard(workspace);
				const previous = await currentIssue(
					workspace,
					findIssue(board.issues, board.displayIds, issueId),
					expectedRevision
				);
				const { title, ...changes } = patch;
				if (Object.keys(patch).length === 0)
					throw new WorkspaceError('VALIDATION_FAILED', 'Provide at least one field to update.');
				const issue = previous.loaded.issue;
				const templates = await loadTemplates(workspace.adapter);
				if (title !== undefined) issue.fields.title = title;
				issue.fields.updatedDate = new Date().toISOString().slice(0, 10);
				applyPatch(
					issue,
					changes,
					templates.find((entry) => entry.id === issue.fields.issueType),
					board
				);
				return writeIssue(workspace, issue, board, templates, previous);
			})
	);

	server.registerTool(
		'quill_get_issue_graph',
		{
			description:
				'Read the immediate incoming and outgoing links, blockers and dependents of an issue. Keeps links to missing issues visible.',
			inputSchema: { issueId: reference, cursor, limit, projectDir: projectDirSchema },
			outputSchema: {
				issue: summary,
				links: z.array(z.object({ from: z.string(), to: z.string(), type: z.string() })),
				related: z.array(summary),
				blockerIds: z.array(z.string()),
				dependentIds: z.array(z.string()),
				totalLinks: z.number().int(),
				nextCursor: z.number().int().nullable()
			},
			annotations
		},
		({ issueId, cursor, limit, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const { issues, displayIds } = await readBoard(workspace);
				const root = findIssue(issues, displayIds, issueId);
				const id = root.issue.id;
				const links = issues.flatMap(({ issue }) =>
					issue.fields.relations
						.filter((edge) => issue.id === id || edge.id === id)
						.map((edge) => ({ from: issue.id, to: edge.id, type: edge.type }))
				);
				const page = links.slice(cursor, cursor + limit);
				const connected = new Set(page.flatMap((link) => [link.from, link.to]));
				const blockers = links.flatMap((link) =>
					link.type === 'blocks' && link.to === id
						? [link.from]
						: link.type === 'depends_on' && link.from === id
							? [link.to]
							: []
				);
				const dependents = links.flatMap((link) =>
					link.type === 'blocks' && link.from === id
						? [link.to]
						: link.type === 'depends_on' && link.to === id
							? [link.from]
							: []
				);
				return {
					issue: summarize(root, displayIds),
					links: page,
					related: issues
						.filter((row) => row.issue.id !== id && connected.has(row.issue.id))
						.map((row) => summarize(row, displayIds)),
					blockerIds: [...new Set(blockers)],
					dependentIds: [...new Set(dependents)],
					totalLinks: links.length,
					nextCursor: cursor + limit < links.length ? cursor + limit : null
				};
			})
	);

	server.registerTool(
		'quill_trash_issue',
		{
			description:
				'Move an issue to recoverable trash. Returns the trash path for quill_restore_issue.',
			inputSchema: { issueId: reference, expectedRevision: revision, projectDir: projectDirSchema },
			outputSchema: trashed,
			annotations: destructive
		},
		({ issueId, expectedRevision, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const { issues, displayIds } = await readBoard(workspace);
				const { loaded } = await currentIssue(
					workspace,
					findIssue(issues, displayIds, issueId),
					expectedRevision
				);
				return {
					id: loaded.issue.id,
					trashPath: await moveIssueToTrash(workspace.adapter, loaded.issue, loaded.sourcePath),
					revision: expectedRevision
				};
			})
	);

	server.registerTool(
		'quill_list_trashed_issues',
		{
			description:
				'List recoverable issue files in trash, with the path and revision required to restore.',
			inputSchema: { cursor, limit, projectDir: projectDirSchema },
			outputSchema: {
				issues: z.array(z.object({ ...trashed, title: z.string() })),
				...paginationSchema
			},
			annotations
		},
		({ cursor, limit, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const entries = (await workspace.adapter.listDirectory(ISSUE_TRASH_DIRECTORY))
					.filter(({ kind, name }) => kind === 'file' && /^\d+-.*\.md$/.test(name))
					.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
				const rows = await Promise.all(
					entries.slice(cursor, cursor + limit).map(async ({ name }) => {
						const trashPath = `${ISSUE_TRASH_DIRECTORY}/${name}`;
						const markdown = await workspace.adapter.readTextFile(trashPath);
						const { issue } = await parseIssueFile(markdown, trashPath);
						return {
							id: issue.id,
							title: issue.fields.title,
							trashPath,
							revision: await revisionOf(markdown)
						};
					})
				);
				return {
					issues: rows,
					total: entries.length,
					nextCursor: cursor + limit < entries.length ? cursor + limit : null
				};
			})
	);

	server.registerTool(
		'quill_restore_issue',
		{
			description:
				'Restore an issue from its listed trash path. Fails if that ID is already active.',
			inputSchema: {
				trashPath: z.string().regex(/^\.quill\.md\/\.trash\/\d+-[^/\\]+\.md$/),
				expectedRevision: revision,
				projectDir: projectDirSchema
			},
			outputSchema: savedSchema,
			annotations: mutation
		},
		({ trashPath, expectedRevision, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => {
				const board = await readBoard(workspace);
				const markdown = await workspace.adapter.readTextFile(trashPath);
				const actualRevision = await revisionOf(markdown);
				if (actualRevision !== expectedRevision)
					throw new WorkspaceError('REVISION_CONFLICT', 'Trash entry changed. List trash again.');
				const { issue } = await parseIssueFile(markdown, trashPath);
				if (board.issues.some((row) => row.issue.id === issue.id))
					throw new WorkspaceError('ALREADY_EXISTS', 'An active issue already has that ID.');
				const path = issuePath(issue, board.config);
				await workspace.adapter.moveFile(trashPath, path);
				const loaded = { issue, sourcePath: path };
				return {
					...summarize(loaded, buildBasicIdMap([...board.issues, loaded])),
					revision: actualRevision
				};
			})
	);
}
