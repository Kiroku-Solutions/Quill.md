import { type McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadConfig } from '../../../src/lib/services/config-loader.ts';
import {
	callWorkspace,
	projectDirSchema,
	WorkspaceError,
	type WorkspaceContext
} from '../workspace.ts';
import { createDocument, listDocuments, readDocument, updateDocument } from './docs.ts';
import { initPreset, isMissing, listPresets } from './init.ts';
import { createTemplate, getTemplates } from './templates.ts';

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const createOnly = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const update = { readOnlyHint: false, destructiveHint: true, idempotentHint: false };

const id = z.string().min(1);
const title = z.string().trim().min(1).max(512);
const documentKind = z.enum(['wiki', 'adr']);
const documentPath = z
	.string()
	.min(1)
	.max(1024)
	.describe('Path relative to the collection, including .md.');
const revision = z
	.string()
	.regex(/^sha256:[a-f0-9]{64}$/)
	.describe('Revision from the last read.');
const documentContent = z.string().max(500_000).describe('Markdown document body.');
const presetLanguage = z.enum(['en', 'es']).default('en');
const documentOutput = { kind: documentKind, id, path: documentPath, revision };
const catalogEntry = z.object({ id, name: z.string() });
const template = z
	.object({
		id,
		name: z.string(),
		icon: z.string(),
		color: z.string(),
		default_status: id,
		fields: z.array(z.record(z.unknown())),
		sections: z.array(z.record(z.unknown()))
	})
	.passthrough();

async function getProject(workspace: WorkspaceContext) {
	let config;
	try {
		config = await loadConfig(workspace.adapter);
	} catch (error) {
		if (error instanceof Error && isMissing(error.cause)) {
			throw new WorkspaceError(
				'NOT_INITIALIZED',
				'The workspace has no config. Use quill_list_presets to choose a preset.'
			);
		}
		throw error;
	}
	const templates = await getTemplates(workspace);
	return {
		project: workspace.root,
		branch: workspace.branch,
		readOnly: workspace.readOnly ?? false,
		productGoal: config.product_goal,
		definitionOfDone: config.definition_of_done,
		statuses: config.statuses,
		defaultStatus: config.default_status,
		users: config.users,
		labels: config.labels,
		kanban: config.kanban,
		gantt: config.gantt,
		environments: config.environments,
		templates
	};
}

export function registerProjectTools(server: McpServer, workspace: WorkspaceContext) {
	server.registerTool(
		'quill_get_project',
		{
			description:
				'Read the current project workflow, status IDs, users, labels, template definitions, and planning settings before editing issues.',
			inputSchema: { projectDir: projectDirSchema },
			outputSchema: {
				project: z.string(),
				branch: z.string().optional(),
				readOnly: z.boolean(),
				productGoal: z.string(),
				definitionOfDone: z.array(z.string()),
				statuses: z.array(catalogEntry.extend({ color: z.string(), category: z.string() })),
				defaultStatus: id,
				users: z.array(catalogEntry),
				labels: z.array(catalogEntry.extend({ color: z.string() })),
				kanban: z.object({ columns: z.array(id) }),
				gantt: z.object({ group_by: z.string(), default_view: z.string() }),
				environments: z.record(z.unknown()).optional(),
				templates: z.array(template)
			},
			annotations: readOnly
		},
		({ projectDir }) => callWorkspace(workspace, projectDir, () => getProject(workspace))
	);

	server.registerTool(
		'quill_list_presets',
		{
			description:
				'List the workflow presets available for project setup, matching the Quill wizard.',
			inputSchema: { language: presetLanguage, projectDir: projectDirSchema },
			outputSchema: { presets: z.array(catalogEntry.extend({ description: z.string() })) },
			annotations: readOnly
		},
		({ language, projectDir }) =>
			callWorkspace(workspace, projectDir, async () => ({
				presets: listPresets(language)
			}))
	);

	server.registerTool(
		'quill_init_preset',
		{
			description:
				'Initialize an empty project from a Quill workflow preset. Fails if setup would replace any existing file.',
			inputSchema: { presetId: id, language: presetLanguage, projectDir: projectDirSchema },
			outputSchema: { presetId: id, language: z.enum(['en', 'es']), templates: z.array(id) },
			annotations: createOnly
		},
		({ presetId, language, projectDir }) =>
			callWorkspace(workspace, projectDir, () => initPreset(workspace, presetId, language))
	);

	server.registerTool(
		'quill_create_template',
		{
			description:
				'Create an issue template. Use quill_get_project to inspect valid statuses and existing template schemas.',
			inputSchema: {
				template: template.optional().describe('Complete Quill template definition.'),
				templateJson: z
					.string()
					.max(500_000)
					.optional()
					.describe('Legacy alternative JSON string.'),
				projectDir: projectDirSchema
			},
			outputSchema: { id, path: z.string() },
			annotations: createOnly
		},
		({ template, templateJson, projectDir }) =>
			callWorkspace(workspace, projectDir, () => createTemplate(workspace, templateJson, template))
	);

	server.registerTool(
		'quill_list_documents',
		{
			description: 'List Markdown paths in the Wiki or ADR collection, including nested folders.',
			inputSchema: {
				kind: documentKind,
				offset: z.number().int().nonnegative().default(0),
				limit: z.number().int().min(1).max(100).default(25),
				projectDir: projectDirSchema
			},
			outputSchema: {
				kind: documentKind,
				paths: z.array(z.string()),
				total: z.number().int(),
				nextOffset: z.number().int().nullable()
			},
			annotations: readOnly
		},
		({ kind, offset, limit, projectDir }) =>
			callWorkspace(workspace, projectDir, () => listDocuments(workspace, kind, offset, limit))
	);

	server.registerTool(
		'quill_read_document',
		{
			description:
				'Read a Wiki page or ADR by path. Returns the Markdown body, immutable flag, integrity state, and revision.',
			inputSchema: { kind: documentKind, path: documentPath, projectDir: projectDirSchema },
			outputSchema: {
				...documentOutput,
				id: id.nullable(),
				content: z.string(),
				immutable: z.boolean(),
				integrityWarning: z.boolean()
			},
			annotations: readOnly
		},
		({ kind, path, projectDir }) =>
			callWorkspace(workspace, projectDir, () => readDocument(workspace, kind, path))
	);

	server.registerTool(
		'quill_create_wiki_page',
		{
			description: 'Create a new Wiki page. Use slashes in the title for nested folders.',
			inputSchema: { title, content: documentContent, projectDir: projectDirSchema },
			outputSchema: documentOutput,
			annotations: createOnly
		},
		({ title, content, projectDir }) =>
			callWorkspace(workspace, projectDir, () => createDocument(workspace, 'wiki', title, content))
	);

	server.registerTool(
		'quill_create_adr',
		{
			description:
				'Create an Architecture Decision Record with status, context, decision, and consequences.',
			inputSchema: {
				title,
				status: z.string().trim().min(1).max(256),
				context: documentContent,
				decision: documentContent,
				consequences: documentContent,
				projectDir: projectDirSchema
			},
			outputSchema: documentOutput,
			annotations: createOnly
		},
		({ title, status, context, decision, consequences, projectDir }) =>
			callWorkspace(workspace, projectDir, () =>
				createDocument(
					workspace,
					'adr',
					title,
					`# ${title}\n\n## Status\n${status}\n\n## Context\n${context}\n\n## Decision\n${decision}\n\n## Consequences\n${consequences}`
				)
			)
	);

	server.registerTool(
		'quill_update_document',
		{
			description:
				'Replace the Markdown body of a mutable Wiki page or ADR, preserving its identity and frontmatter.',
			inputSchema: {
				kind: documentKind,
				path: documentPath,
				expectedRevision: revision,
				content: documentContent,
				projectDir: projectDirSchema
			},
			outputSchema: documentOutput,
			annotations: update
		},
		({ kind, path, expectedRevision, content, projectDir }) =>
			callWorkspace(workspace, projectDir, () =>
				updateDocument(workspace, kind, path, expectedRevision, content)
			)
	);

	server.registerResource(
		'project',
		'quill://workspace/project',
		{
			description: 'Workflow, catalogs, and templates of the bound Quill workspace.',
			mimeType: 'application/json'
		},
		async (uri) => ({
			contents: [
				{
					uri: uri.href,
					mimeType: 'application/json',
					text: JSON.stringify(await workspace.run(() => getProject(workspace)))
				}
			]
		})
	);

	server.registerResource(
		'document',
		new ResourceTemplate('quill://workspace/documents/{kind}/{path}', {
			list: undefined
		}),
		{
			description:
				'Markdown body of a Wiki page or ADR. Percent-encode the collection-relative path, including nested slashes.',
			mimeType: 'text/markdown'
		},
		async (uri, variables) => {
			const kind = documentKind.parse(variables.kind);
			const path = documentPath.parse(decodeURIComponent(String(variables.path)));
			const doc = await workspace.run(() => readDocument(workspace, kind, path));
			return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: doc.content }] };
		}
	);

	server.registerPrompt(
		'quill_plan_sprint',
		{
			description:
				'Inspect sprint dependencies, missing estimates, and readiness before proposing a plan.',
			argsSchema: { sprintId: id.describe('ID of the sprint to plan') }
		},
		({ sprintId }) => ({
			messages: [
				{
					role: 'user',
					content: {
						type: 'text',
						text: `Review sprint ${JSON.stringify(sprintId)} in the bound Quill project. Read the project workflow, then list the sprint's issues and check their dependencies. Summarize blockers, missing estimates, and readiness. Propose changes before applying them.`
					}
				}
			]
		})
	);
}
