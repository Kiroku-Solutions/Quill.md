/**
 * Multi-environment support inside `.quill.md/envs/` (Workstream 3).
 *
 * Implements Option B cross-environment sync:
 *  - Projects without `config.environments` (or with `enabled: false` / empty
 *    `items`) resolve straight to `.quill.md` / `.quill.md/issues` with zero
 *    overhead and 100% backwards compatibility.
 *  - Environments with `sync_policy: 'metadata'` (e.g. Languages: `es`, `en`)
 *    automatically propagate operational metadata across linked siblings
 *    sharing the same `customFields.sync_group` UUID while preserving each
 *    sibling's localized `title` and `sections`.
 *  - Environments with `sync_policy: 'linked_only'` (e.g. Stages: `dev`,
 *    `qa`, `prod`) share a `sync_group` link for cross-environment navigation
 *    and visibility, but NEVER overwrite each other's status or progress.
 */

import type {
	ReadOnlyDirectoryAdapter,
	WritableDirectoryAdapter
} from '../adapters/directory-adapter.ts';
import type {
	Config,
	EnvironmentDef,
	EnvironmentsConfig,
	EnvironmentSyncPolicy,
	FrontmatterValue,
	Issue,
	LoadedIssue
} from '../types/index.ts';
import { loadIssues } from './issue-loader.ts';
import { saveIssue } from './issue-saver.ts';
import { nextIssueId } from './slugs.ts';

export const DEFAULT_ROOT = '.quill.md';
export const ENVS_DIR = '.quill.md/envs';

/** Non-prose custom frontmatter keys propagated under Option B `'metadata'` sync. */
const SYNCED_CUSTOM_FIELD_KEYS = ['priority', 'story_points', 'jira_key', 'jira_priority'] as const;

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export interface LinkedSiblingSummary {
	envId: string;
	envName: string;
	envColor?: string;
	syncPolicy: EnvironmentSyncPolicy;
	issueId: string;
	title: string;
	status: string;
}

function cloneValue<T>(value: T): T {
	if (typeof structuredClone === 'function') {
		return structuredClone(value);
	}
	return JSON.parse(JSON.stringify(value)) as T;
}

function getSyncGroup(issue: Issue): string | null {
	const raw = issue.customFields['sync_group'];
	return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

function hasActiveEnvironments(config: Config | null): config is Config & {
	environments: EnvironmentsConfig;
} {
	return Boolean(config?.environments?.enabled && config.environments.items.length > 0);
}

/**
 * Validate and normalize a relative environment path under `.quill.md/envs/`.
 *
 * Accepts safe relative POSIX segments like `'es'`, `'prod'`, or `'es/prod'`.
 * Rejects empty strings, leading/trailing slashes, backslashes, `..` traversal,
 * empty segments (`//`), hidden dotfiles, and invalid characters.
 */
export function sanitizeEnvPath(raw: string): string {
	if (typeof raw !== 'string') {
		throw new Error('Environment path must be a string');
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		throw new Error('Environment path cannot be empty');
	}
	if (trimmed.startsWith('/') || trimmed.endsWith('/')) {
		throw new Error(`Environment path must not start or end with "/": "${raw}"`);
	}
	if (trimmed.includes('\\')) {
		throw new Error(`Environment path must use POSIX "/" separators: "${raw}"`);
	}

	const segments = trimmed.split('/');
	for (const seg of segments) {
		if (seg.length === 0) {
			throw new Error(`Environment path contains an empty segment: "${raw}"`);
		}
		if (seg === '.' || seg === '..' || seg.includes('..')) {
			throw new Error(`Environment path cannot contain ".." traversal: "${raw}"`);
		}
		if (!SAFE_SEGMENT_RE.test(seg)) {
			throw new Error(
				`Invalid environment path segment "${seg}" in "${raw}". Use letters, numbers, ".", "_", or "-".`
			);
		}
	}

	return segments.join('/');
}

/**
 * Resolve the storage root for `envId`.
 *
 * Returns `'.quill.md'` when environments are absent, disabled, or empty.
 * Otherwise resolves to `.quill.md/envs/<sanitized-path>`, falling back to
 * `default_env` and then `items[0]` when `envId` is omitted or unknown.
 */
export function resolveEnvRoot(envId: string | null | undefined, config: Config | null): string {
	if (!hasActiveEnvironments(config)) {
		return DEFAULT_ROOT;
	}

	const envs = config.environments;
	const targetId = envId ?? envs.default_env;
	const found: EnvironmentDef =
		envs.items.find((item) => item.id === targetId) ??
		envs.items.find((item) => item.id === envs.default_env) ??
		envs.items[0];

	return `${ENVS_DIR}/${sanitizeEnvPath(found.path)}`;
}

/**
 * Resolve the issues directory for `envId`.
 *
 * Returns `'.quill.md/issues'` for simple (non-env) projects, or
 * `'.quill.md/envs/<path>/issues'` when environments are enabled.
 */
export function resolveEnvIssuesDir(
	envId: string | null | undefined,
	config: Config | null
): string {
	return `${resolveEnvRoot(envId, config)}/issues`;
}

/**
 * Build a starter `EnvironmentsConfig` preset for the Environment Wizard.
 */
export function buildEnvironmentPreset(
	mode: 'languages' | 'stages' | 'hybrid'
): EnvironmentsConfig {
	switch (mode) {
		case 'languages':
			return {
				enabled: true,
				mode: 'languages',
				default_env: 'es',
				items: [
					{
						id: 'es',
						name: 'Español',
						path: 'es',
						sync_policy: 'metadata',
						color: '#2563eb'
					},
					{
						id: 'en',
						name: 'English',
						path: 'en',
						sync_policy: 'metadata',
						color: '#16a34a'
					}
				]
			};
		case 'stages':
			return {
				enabled: true,
				mode: 'stages',
				default_env: 'dev',
				items: [
					{
						id: 'dev',
						name: 'Development',
						path: 'dev',
						sync_policy: 'linked_only',
						color: '#2563eb'
					},
					{
						id: 'qa',
						name: 'QA / Staging',
						path: 'qa',
						sync_policy: 'linked_only',
						color: '#d97706'
					},
					{
						id: 'prod',
						name: 'Production',
						path: 'prod',
						sync_policy: 'linked_only',
						color: '#dc2626'
					}
				]
			};
		case 'hybrid':
			return {
				enabled: true,
				mode: 'custom',
				default_env: 'es-qa',
				items: [
					{
						id: 'es-qa',
						name: 'Español · QA',
						path: 'es/qa',
						group: 'es',
						sync_policy: 'linked_only',
						color: '#2563eb'
					},
					{
						id: 'es-prod',
						name: 'Español · Prod',
						path: 'es/prod',
						group: 'es',
						sync_policy: 'linked_only',
						color: '#1d4ed8'
					},
					{
						id: 'en-qa',
						name: 'English · QA',
						path: 'en/qa',
						group: 'en',
						sync_policy: 'linked_only',
						color: '#16a34a'
					},
					{
						id: 'en-prod',
						name: 'English · Prod',
						path: 'en/prod',
						group: 'en',
						sync_policy: 'linked_only',
						color: '#15803d'
					}
				]
			};
	}
}

/**
 * Scaffold environment configuration and optionally seed existing root
 * `.quill.md/issues` into each target environment as `sync_group`-linked copies.
 *
 * Every seeded copy is written via `saveIssue` so it lands in the right
 * `open/` or `closed/` folder with a fresh valid SHA-256 `integrity_hash`.
 * `seededCount` reports the total number of linked issue copies written.
 */
export async function scaffoldEnvironments(
	adapter: WritableDirectoryAdapter,
	config: Config,
	envsConfig: EnvironmentsConfig,
	options?: { seedFromRoot?: boolean; targetEnvIds?: readonly string[] }
): Promise<{ updatedConfig: Config; seededCount: number }> {
	const normalizedItems: EnvironmentDef[] = envsConfig.items.map((item) => ({
		...item,
		path: sanitizeEnvPath(item.path)
	}));

	const normalizedEnvs: EnvironmentsConfig = {
		...envsConfig,
		items: normalizedItems
	};

	const updatedConfig: Config = {
		...config,
		environments: normalizedEnvs
	};

	let seededCount = 0;

	if (!options?.seedFromRoot || !normalizedEnvs.enabled || normalizedItems.length === 0) {
		return { updatedConfig, seededCount };
	}

	const rootIssues = await loadIssues(adapter);
	if (rootIssues.length === 0) {
		return { updatedConfig, seededCount };
	}

	const targetFilter =
		options.targetEnvIds && options.targetEnvIds.length > 0 ? new Set(options.targetEnvIds) : null;
	const targetEnvs = targetFilter
		? normalizedItems.filter((env) => targetFilter.has(env.id))
		: normalizedItems;

	// Preload existing sync_groups per target environment to keep re-scaffolding idempotent.
	const existingGroupsByEnv = new Map<string, Set<string>>();
	for (const env of targetEnvs) {
		const envIssuesDir = resolveEnvIssuesDir(env.id, updatedConfig);
		const existing = await loadIssues(adapter, envIssuesDir);
		const groups = new Set<string>();
		for (const loaded of existing) {
			const group = getSyncGroup(loaded.issue);
			if (group) groups.add(group);
		}
		existingGroupsByEnv.set(env.id, groups);
	}

	for (const rootLoaded of rootIssues) {
		const source = rootLoaded.issue;
		let syncGroup = getSyncGroup(source);
		if (!syncGroup) {
			syncGroup = globalThis.crypto.randomUUID();
			// Persist the generated sync_group back onto the root issue so subsequent
			// environment additions link to the exact same sync_group idempotently.
			const patchedRoot: Issue = {
				...source,
				fields: {
					...source.fields,
					labels: [...source.fields.labels],
					relations: source.fields.relations.map((r) => ({ ...r }))
				},
				customFields: {
					...cloneValue(source.customFields),
					sync_group: syncGroup
				},
				sections: source.sections.map((s) => ({ ...s }))
			};
			await saveIssue(adapter, patchedRoot, rootLoaded.sourcePath, config);
		}

		for (const env of targetEnvs) {
			const envGroups = existingGroupsByEnv.get(env.id);
			if (envGroups?.has(syncGroup)) continue;

			const targetIssuesDir = resolveEnvIssuesDir(env.id, updatedConfig);
			const copy: Issue = {
				id: nextIssueId(),
				fields: {
					...source.fields,
					labels: [...source.fields.labels],
					relations: source.fields.relations.map((r) => ({ ...r }))
				},
				customFields: {
					...cloneValue(source.customFields),
					sync_group: syncGroup
				},
				integrityHash: null,
				sections: source.sections.map((s) => ({ ...s })),
				integrityWarning: false
			};

			await saveIssue(adapter, copy, null, updatedConfig, targetIssuesDir);
			envGroups?.add(syncGroup);
			seededCount++;
		}
	}

	return { updatedConfig, seededCount };
}

/**
 * Clone an issue from `sourceEnvId` into `targetEnvId` as a `sync_group`-linked sibling.
 *
 * Ensures `sourceIssue.customFields.sync_group` carries a UUID (setting it and
 * re-saving `sourceIssue` in `sourceEnvId` if absent), then creates a linked
 * sibling with a fresh UUID in `targetEnvId`.
 */
export async function cloneIssueToEnvironment(
	adapter: WritableDirectoryAdapter,
	sourceIssue: Issue,
	sourcePath: string,
	sourceEnvId: string,
	targetEnvId: string,
	config: Config
): Promise<{ updatedSource: LoadedIssue; createdTarget: LoadedIssue }> {
	if (sourceEnvId === targetEnvId) {
		throw new Error(`Cannot clone issue into the same environment "${sourceEnvId}"`);
	}

	let syncGroup = getSyncGroup(sourceIssue);
	let updatedSource: LoadedIssue;

	if (!syncGroup) {
		syncGroup = globalThis.crypto.randomUUID();
		const patchedSource: Issue = {
			...sourceIssue,
			fields: {
				...sourceIssue.fields,
				labels: [...sourceIssue.fields.labels],
				relations: sourceIssue.fields.relations.map((r) => ({ ...r }))
			},
			customFields: {
				...cloneValue(sourceIssue.customFields),
				sync_group: syncGroup
			},
			sections: sourceIssue.sections.map((s) => ({ ...s }))
		};
		const sourceIssuesDir = resolveEnvIssuesDir(sourceEnvId, config);
		updatedSource = await saveIssue(adapter, patchedSource, sourcePath, config, sourceIssuesDir);
	} else {
		updatedSource = { issue: sourceIssue, sourcePath };
	}

	const targetIssuesDir = resolveEnvIssuesDir(targetEnvId, config);
	const targetIssue: Issue = {
		id: nextIssueId(),
		fields: {
			...updatedSource.issue.fields,
			labels: [...updatedSource.issue.fields.labels],
			relations: updatedSource.issue.fields.relations.map((r) => ({ ...r }))
		},
		customFields: {
			...cloneValue(updatedSource.issue.customFields),
			sync_group: syncGroup
		},
		integrityHash: null,
		sections: updatedSource.issue.sections.map((s) => ({ ...s })),
		integrityWarning: false
	};

	const createdTarget = await saveIssue(adapter, targetIssue, null, config, targetIssuesDir);
	return { updatedSource, createdTarget };
}

/**
 * Option B cross-environment metadata sync.
 *
 * Propagates operational metadata (`status`, `assignee`, `labels`, dates,
 * `duration`, `sprintId`, `estimate`, and non-prose custom fields
 * `priority`, `story_points`, `jira_key`, `jira_priority`) ONLY when BOTH the
 * source environment and the target environment have `sync_policy === 'metadata'`.
 *
 * Localized prose (`title` and `sections`) on every target sibling is always
 * preserved untouched. Stages (`sync_policy === 'linked_only'`) are never
 * overwritten.
 */
export async function syncLinkedIssues(
	adapter: WritableDirectoryAdapter,
	sourceIssue: Issue,
	sourceEnvId: string,
	config: Config | null
): Promise<{ syncedEnvIds: string[] }> {
	const syncGroup = getSyncGroup(sourceIssue);
	if (!syncGroup || !hasActiveEnvironments(config)) {
		return { syncedEnvIds: [] };
	}

	const sourceEnv = config.environments.items.find((env) => env.id === sourceEnvId);
	if (!sourceEnv || sourceEnv.sync_policy !== 'metadata') {
		return { syncedEnvIds: [] };
	}

	const syncedEnvIds: string[] = [];

	for (const targetEnv of config.environments.items) {
		if (targetEnv.id === sourceEnvId || targetEnv.sync_policy !== 'metadata') {
			continue;
		}

		const targetIssuesDir = resolveEnvIssuesDir(targetEnv.id, config);
		const targetIssues = await loadIssues(adapter, targetIssuesDir);
		const matchingSiblings = targetIssues.filter(
			(loaded) => getSyncGroup(loaded.issue) === syncGroup
		);

		if (matchingSiblings.length === 0) continue;

		for (const sibling of matchingSiblings) {
			const updatedCustomFields: Record<string, FrontmatterValue> = cloneValue(
				sibling.issue.customFields
			);

			for (const key of SYNCED_CUSTOM_FIELD_KEYS) {
				if (Object.prototype.hasOwnProperty.call(sourceIssue.customFields, key)) {
					updatedCustomFields[key] = cloneValue(sourceIssue.customFields[key]);
				} else {
					delete updatedCustomFields[key];
				}
			}

			const updatedSibling: Issue = {
				...sibling.issue,
				fields: {
					...sibling.issue.fields,
					status: sourceIssue.fields.status,
					assignee: sourceIssue.fields.assignee,
					labels: [...sourceIssue.fields.labels],
					startDate: sourceIssue.fields.startDate,
					endDate: sourceIssue.fields.endDate,
					duration: sourceIssue.fields.duration,
					sprintId: sourceIssue.fields.sprintId,
					estimate: sourceIssue.fields.estimate,
					updatedDate: sourceIssue.fields.updatedDate
				},
				customFields: updatedCustomFields,
				sections: sibling.issue.sections.map((s) => ({ ...s }))
			};

			await saveIssue(adapter, updatedSibling, sibling.sourcePath, config, targetIssuesDir);
		}

		syncedEnvIds.push(targetEnv.id);
	}

	return { syncedEnvIds };
}

/**
 * Find all sibling issues across other environments that share `syncGroup`.
 */
export async function findLinkedSiblings(
	adapter: ReadOnlyDirectoryAdapter,
	syncGroup: string | null | undefined,
	currentEnvId: string | null,
	config: Config | null
): Promise<LinkedSiblingSummary[]> {
	if (!syncGroup || !hasActiveEnvironments(config)) {
		return [];
	}

	const results: LinkedSiblingSummary[] = [];

	for (const env of config.environments.items) {
		if (env.id === currentEnvId) continue;

		const envIssuesDir = resolveEnvIssuesDir(env.id, config);
		const issues = await loadIssues(adapter, envIssuesDir);

		for (const loaded of issues) {
			if (getSyncGroup(loaded.issue) === syncGroup) {
				results.push({
					envId: env.id,
					envName: env.name,
					envColor: env.color,
					syncPolicy: env.sync_policy,
					issueId: loaded.issue.id,
					title: loaded.issue.fields.title,
					status: loaded.issue.fields.status
				});
			}
		}
	}

	return results;
}
