import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryFsAdapter } from '$lib/adapters/memory-fs';
import { GitHubProvider } from '$lib/adapters/providers/github';
import { GitLabProvider } from '$lib/adapters/providers/gitlab';
import { validateConfigShape } from '$lib/services/config-loader';
import {
	buildEnvironmentPreset,
	cloneIssueToEnvironment,
	DEFAULT_ROOT,
	ENVS_DIR,
	findLinkedSiblings,
	resolveEnvIssuesDir,
	resolveEnvRoot,
	sanitizeEnvPath,
	scaffoldEnvironments,
	syncLinkedIssues
} from '$lib/services/environments';
import { loadIssues } from '$lib/services/issue-loader';
import { createIssue, saveIssue } from '$lib/services/issue-saver';
import type { Config, EnvironmentsConfig, Issue } from '$lib/types';

function makeBaseConfig(environments?: EnvironmentsConfig): Config {
	return {
		product_goal: '',
		definition_of_done: [],
		statuses: [
			{ id: 'open', name: 'Open', color: '#2563eb', category: 'todo' },
			{ id: 'in_progress', name: 'In Progress', color: '#d97706', category: 'doing' },
			{ id: 'done', name: 'Done', color: '#16a34a', category: 'done' }
		],
		default_status: 'open',
		labels: [
			{ id: 'bug', name: 'Bug', color: '#dc2626' },
			{ id: 'feature', name: 'Feature', color: '#2563eb' }
		],
		users: [
			{ id: 'alice', name: 'Alice' },
			{ id: 'bob', name: 'Bob' }
		],
		kanban: { columns: ['open', 'in_progress', 'done'] },
		gantt: { group_by: 'assignee', default_view: 'week' },
		remote: {},
		...(environments ? { environments } : {})
	};
}

describe('sanitizeEnvPath', () => {
	it('accepts valid single and nested POSIX relative segments', () => {
		expect(sanitizeEnvPath('es')).toBe('es');
		expect(sanitizeEnvPath('es/prod')).toBe('es/prod');
		expect(sanitizeEnvPath('  en-US/v1.0/qa_1  ')).toBe('en-US/v1.0/qa_1');
	});

	it('rejects traversal, leading/trailing slashes, backslashes, and invalid characters', () => {
		expect(() => sanitizeEnvPath('')).toThrow();
		expect(() => sanitizeEnvPath('   ')).toThrow();
		expect(() => sanitizeEnvPath('/es')).toThrow();
		expect(() => sanitizeEnvPath('es/')).toThrow();
		expect(() => sanitizeEnvPath('../secret')).toThrow();
		expect(() => sanitizeEnvPath('es/../prod')).toThrow();
		expect(() => sanitizeEnvPath('es//prod')).toThrow();
		expect(() => sanitizeEnvPath('es\\prod')).toThrow();
		expect(() => sanitizeEnvPath('.hidden')).toThrow();
		expect(() => sanitizeEnvPath('es prod')).toThrow();
	});
});

describe('resolveEnvRoot & resolveEnvIssuesDir (zero-overhead fallback)', () => {
	it('defaults to .quill.md / .quill.md/issues when environments are absent, disabled, or empty', () => {
		expect(resolveEnvRoot(null, null)).toBe(DEFAULT_ROOT);
		expect(resolveEnvIssuesDir(null, null)).toBe('.quill.md/issues');

		const plainConfig = makeBaseConfig();
		expect(resolveEnvRoot('es', plainConfig)).toBe(DEFAULT_ROOT);
		expect(resolveEnvIssuesDir('es', plainConfig)).toBe('.quill.md/issues');

		const disabledConfig = makeBaseConfig({
			...buildEnvironmentPreset('languages'),
			enabled: false
		});
		expect(resolveEnvIssuesDir('es', disabledConfig)).toBe('.quill.md/issues');

		const emptyConfig = makeBaseConfig({
			enabled: true,
			mode: 'custom',
			default_env: '',
			items: []
		});
		expect(resolveEnvIssuesDir('es', emptyConfig)).toBe('.quill.md/issues');
	});

	it('resolves active, default, and nested paths when enabled', () => {
		const hybridConfig = makeBaseConfig(buildEnvironmentPreset('hybrid'));
		expect(resolveEnvRoot('en-prod', hybridConfig)).toBe(`${ENVS_DIR}/en/prod`);
		expect(resolveEnvIssuesDir('en-prod', hybridConfig)).toBe('.quill.md/envs/en/prod/issues');
		// Falls back to default_env ('es-qa') when envId is null or unknown
		expect(resolveEnvIssuesDir(null, hybridConfig)).toBe('.quill.md/envs/es/qa/issues');
		expect(resolveEnvIssuesDir('nonexistent', hybridConfig)).toBe('.quill.md/envs/es/qa/issues');
	});
});

describe('buildEnvironmentPreset', () => {
	it('builds languages, stages, and hybrid presets with Option B policies', () => {
		const langs = buildEnvironmentPreset('languages');
		expect(langs.mode).toBe('languages');
		expect(langs.default_env).toBe('es');
		expect(langs.items.map((i) => i.id)).toEqual(['es', 'en']);
		expect(langs.items.every((i) => i.sync_policy === 'metadata')).toBe(true);

		const stages = buildEnvironmentPreset('stages');
		expect(stages.mode).toBe('stages');
		expect(stages.default_env).toBe('dev');
		expect(stages.items.map((i) => i.id)).toEqual(['dev', 'qa', 'prod']);
		expect(stages.items.every((i) => i.sync_policy === 'linked_only')).toBe(true);

		const hybrid = buildEnvironmentPreset('hybrid');
		expect(hybrid.mode).toBe('custom');
		expect(hybrid.default_env).toBe('es-qa');
		expect(hybrid.items.map((i) => i.path)).toEqual(['es/qa', 'es/prod', 'en/qa', 'en/prod']);
		expect(hybrid.items.map((i) => i.group)).toEqual(['es', 'es', 'en', 'en']);
	});
});

describe('scaffoldEnvironments', () => {
	let fs: MemoryFsAdapter;

	beforeEach(() => {
		fs = new MemoryFsAdapter();
	});

	it('seeds existing root issues into all environments with shared sync_group and valid hashes', async () => {
		const baseConfig = makeBaseConfig();
		await createIssue(
			fs,
			{
				title: 'Root issue 1',
				issueType: 'task',
				author: 'alice',
				today: '2026-01-10',
				sections: [{ name: 'Description', markdown: 'Original body' }]
			},
			baseConfig
		);
		await createIssue(
			fs,
			{
				title: 'Root issue 2',
				issueType: 'bug',
				author: 'bob',
				today: '2026-01-11',
				customFields: { sync_group: 'preset-group-2' }
			},
			baseConfig
		);

		const preset = buildEnvironmentPreset('languages');
		const { updatedConfig, seededCount } = await scaffoldEnvironments(fs, baseConfig, preset, {
			seedFromRoot: true
		});

		expect(updatedConfig.environments?.enabled).toBe(true);
		expect(seededCount).toBe(4); // 2 issues x 2 environments

		const esIssues = await loadIssues(fs, resolveEnvIssuesDir('es', updatedConfig));
		const enIssues = await loadIssues(fs, resolveEnvIssuesDir('en', updatedConfig));
		expect(esIssues).toHaveLength(2);
		expect(enIssues).toHaveLength(2);

		// Every seeded copy has a valid SHA-256 integrity hash
		for (const li of [...esIssues, ...enIssues]) {
			expect(li.issue.integrityWarning).toBe(false);
			expect(li.issue.integrityHash).toMatch(/^sha256:[a-f0-9]{64}$/);
		}

		// Same sync_group across es and en, preserving pre-existing sync_group
		const esGroups = esIssues.map((li) => li.issue.customFields['sync_group']).sort();
		const enGroups = enIssues.map((li) => li.issue.customFields['sync_group']).sort();
		expect(esGroups).toEqual(enGroups);
		expect(esGroups).toContain('preset-group-2');

		// Re-running scaffold with seedFromRoot is idempotent (no duplicates)
		const second = await scaffoldEnvironments(fs, updatedConfig, preset, { seedFromRoot: true });
		expect(second.seededCount).toBe(0);
	});

	it('does not seed issues when seedFromRoot is false', async () => {
		const baseConfig = makeBaseConfig();
		await createIssue(fs, { title: 'Root only', issueType: 'task', author: 'alice' }, baseConfig);

		const preset = buildEnvironmentPreset('stages');
		const { updatedConfig, seededCount } = await scaffoldEnvironments(fs, baseConfig, preset, {
			seedFromRoot: false
		});

		expect(seededCount).toBe(0);
		expect(await loadIssues(fs, resolveEnvIssuesDir('dev', updatedConfig))).toEqual([]);
	});
});

describe('cloneIssueToEnvironment & findLinkedSiblings', () => {
	let fs: MemoryFsAdapter;

	beforeEach(() => {
		fs = new MemoryFsAdapter();
	});

	it('assigns sync_group to source if absent, clones into target env, and discovers linked siblings', async () => {
		const config = makeBaseConfig(buildEnvironmentPreset('languages'));
		const esDir = resolveEnvIssuesDir('es', config);
		const source = await createIssue(
			fs,
			{
				title: 'Inicio de sesión',
				issueType: 'task',
				author: 'alice',
				today: '2026-02-01',
				sections: [{ name: 'Descripción', markdown: 'Texto en español' }]
			},
			config,
			esDir
		);

		expect(source.issue.customFields['sync_group']).toBeUndefined();

		const { updatedSource, createdTarget } = await cloneIssueToEnvironment(
			fs,
			source.issue,
			source.sourcePath,
			'es',
			'en',
			config
		);

		const group = updatedSource.issue.customFields['sync_group'];
		expect(typeof group).toBe('string');
		expect(createdTarget.issue.customFields['sync_group']).toBe(group);
		expect(createdTarget.issue.id).not.toBe(updatedSource.issue.id);
		expect(createdTarget.sourcePath).toContain('.quill.md/envs/en/issues/open/');
		expect(createdTarget.issue.integrityWarning).toBe(false);
		expect(updatedSource.issue.integrityWarning).toBe(false);

		const siblingsFromEs = await findLinkedSiblings(fs, String(group), 'es', config);
		expect(siblingsFromEs).toEqual([
			{
				envId: 'en',
				envName: 'English',
				envColor: '#16a34a',
				syncPolicy: 'metadata',
				issueId: createdTarget.issue.id,
				title: 'Inicio de sesión',
				status: 'open'
			}
		]);
	});
});

describe('syncLinkedIssues (Option B)', () => {
	let fs: MemoryFsAdapter;

	beforeEach(() => {
		fs = new MemoryFsAdapter();
	});

	it('auto-syncs operational metadata across Languages while preserving localized title & sections', async () => {
		const config = makeBaseConfig(buildEnvironmentPreset('languages'));
		const esDir = resolveEnvIssuesDir('es', config);
		const enDir = resolveEnvIssuesDir('en', config);

		const esLoaded = await createIssue(
			fs,
			{
				title: 'Implementar OAuth',
				issueType: 'feature',
				author: 'alice',
				today: '2026-03-01',
				status: 'open',
				customFields: {
					sync_group: 'grp-oauth',
					priority: 'high',
					story_points: 5,
					jira_key: 'PROJ-42',
					jira_priority: 'P1',
					locale_note: 'Nota solo en ES'
				},
				sections: [{ name: 'Descripción', markdown: 'Detalles en español' }]
			},
			config,
			esDir
		);

		const enLoaded = await createIssue(
			fs,
			{
				title: 'Implement OAuth',
				issueType: 'feature',
				author: 'alice',
				today: '2026-03-01',
				status: 'open',
				customFields: {
					sync_group: 'grp-oauth',
					priority: 'low',
					locale_note: 'English-only note'
				},
				sections: [{ name: 'Description', markdown: 'English details preserved!' }]
			},
			config,
			enDir
		);

		// Update operational metadata on the Spanish issue (including moving to 'done' -> closed/)
		const updatedEs: Issue = {
			...esLoaded.issue,
			fields: {
				...esLoaded.issue.fields,
				title: 'Implementar OAuth v2 (ES)',
				status: 'done',
				assignee: 'bob',
				labels: ['feature'],
				startDate: '2026-03-02',
				endDate: '2026-03-10',
				duration: 8,
				sprintId: 'sprint-4',
				estimate: 5,
				updatedDate: '2026-03-05'
			},
			sections: [{ name: 'Descripción', markdown: 'Nuevo texto ES' }]
		};
		await saveIssue(fs, updatedEs, esLoaded.sourcePath, config, esDir);

		const result = await syncLinkedIssues(fs, updatedEs, 'es', config);
		expect(result.syncedEnvIds).toEqual(['en']);

		const reloadedEn = await loadIssues(fs, enDir);
		expect(reloadedEn).toHaveLength(1);
		const enIssue = reloadedEn[0]!;

		// Operational metadata synced + moved to closed/ folder with valid SHA-256 hash
		expect(enIssue.sourcePath).toContain('.quill.md/envs/en/issues/closed/');
		expect(enIssue.issue.integrityWarning).toBe(false);
		expect(enIssue.issue.fields.status).toBe('done');
		expect(enIssue.issue.fields.assignee).toBe('bob');
		expect(enIssue.issue.fields.labels).toEqual(['feature']);
		expect(enIssue.issue.fields.startDate).toBe('2026-03-02');
		expect(enIssue.issue.fields.endDate).toBe('2026-03-10');
		expect(enIssue.issue.fields.duration).toBe(8);
		expect(enIssue.issue.fields.sprintId).toBe('sprint-4');
		expect(enIssue.issue.fields.estimate).toBe(5);
		expect(enIssue.issue.customFields['priority']).toBe('high');
		expect(enIssue.issue.customFields['story_points']).toBe(5);
		expect(enIssue.issue.customFields['jira_key']).toBe('PROJ-42');
		expect(enIssue.issue.customFields['jira_priority']).toBe('P1');

		// Localized prose and locale-specific custom fields MUST be preserved!
		expect(enIssue.issue.id).toBe(enLoaded.issue.id);
		expect(enIssue.issue.fields.title).toBe('Implement OAuth');
		expect(enIssue.issue.sections).toEqual([
			{ name: 'Description', markdown: 'English details preserved!' }
		]);
		expect(enIssue.issue.customFields['locale_note']).toBe('English-only note');
	});

	it('NEVER overwrites linked siblings in Stages (sync_policy: linked_only)', async () => {
		const config = makeBaseConfig(buildEnvironmentPreset('stages'));
		const devDir = resolveEnvIssuesDir('dev', config);
		const prodDir = resolveEnvIssuesDir('prod', config);

		const devLoaded = await createIssue(
			fs,
			{
				title: 'Checkout fix',
				issueType: 'bug',
				author: 'alice',
				status: 'done',
				customFields: { sync_group: 'grp-checkout' }
			},
			config,
			devDir
		);
		await createIssue(
			fs,
			{
				title: 'Checkout fix',
				issueType: 'bug',
				author: 'alice',
				status: 'open',
				customFields: { sync_group: 'grp-checkout' }
			},
			config,
			prodDir
		);

		const result = await syncLinkedIssues(fs, devLoaded.issue, 'dev', config);
		expect(result.syncedEnvIds).toEqual([]);

		const prodIssues = await loadIssues(fs, prodDir);
		expect(prodIssues[0]?.issue.fields.status).toBe('open');
	});
});

describe('config-loader validateConfigShape with environments', () => {
	it('accepts a config with valid environments and rejects malformed environments', () => {
		const valid = makeBaseConfig(buildEnvironmentPreset('hybrid'));
		const parsed = validateConfigShape(valid);
		expect(parsed.environments?.items).toHaveLength(4);

		const invalid = {
			...makeBaseConfig(),
			environments: {
				enabled: true,
				mode: 'invalid_mode',
				default_env: 'es',
				items: []
			}
		};
		expect(() => validateConfigShape(invalid)).toThrow(/environments\.mode/);

		const traversal = {
			...makeBaseConfig(),
			environments: {
				enabled: true,
				mode: 'languages',
				default_env: 'es',
				items: [{ id: 'es', name: 'Español', path: '../secret', sync_policy: 'metadata' }]
			}
		};
		expect(() => validateConfigShape(traversal)).toThrow(/environments\.items\[0\]\.path/);

		const badColor = {
			...makeBaseConfig(),
			environments: {
				enabled: true,
				mode: 'languages',
				default_env: 'es',
				items: [
					{
						id: 'es',
						name: 'Español',
						path: 'es',
						sync_policy: 'metadata',
						color: 'red; background-image: url(evil)'
					}
				]
			}
		};
		expect(() => validateConfigShape(badColor)).toThrow(/environments\.items\[0\]\.color/);
	});
});

describe('GitHub & GitLab multi-env subtree fetch', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('GitHubProvider.fetchAll (GraphQL) unpacks nested .quill.md/envs/es/prod/issues/open/*.md', async () => {
		const provider = new GitHubProvider();
		const branch = { sha: 'a'.repeat(40), treeSha: 'b'.repeat(40) };

		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					data: {
						repository: {
							config: { oid: 'csha', isTruncated: false, text: '{}' },
							templates: null,
							issues: null,
							adr: null,
							wiki: null,
							todos: null,
							envs: {
								oid: 'envssha',
								entries: [
									{
										name: 'es',
										type: 'tree',
										path: 'es',
										object: {
											oid: 'essha',
											entries: [
												{
													name: 'prod',
													type: 'tree',
													path: 'es/prod',
													object: {
														oid: 'prodsha',
														entries: [
															{
																name: 'issues',
																type: 'tree',
																path: 'es/prod/issues',
																object: {
																	oid: 'isssha',
																	entries: [
																		{
																			name: 'open',
																			type: 'tree',
																			path: 'es/prod/issues/open',
																			object: {
																				oid: 'opensha',
																				entries: [
																					{
																						name: '0001-hola.md',
																						type: 'blob',
																						path: 'es/prod/issues/open/0001-hola.md',
																						object: {
																							oid: 'blobsha',
																							isTruncated: false,
																							text: '# Hola'
																						}
																					}
																				]
																			}
																		}
																	]
																}
															}
														]
													}
												}
											]
										}
									}
								]
							}
						}
					}
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			)
		);

		const files = await provider.fetchAll(
			provider.parseUrl(new URL('https://github.com/acme/widgets')),
			branch,
			'multi-env-pat'
		);

		const body = JSON.parse(String((fetchSpy.mock.calls[0]?.[1] as RequestInit).body)) as {
			variables: Record<string, string>;
		};
		expect(body.variables.envsExpr).toBe(`${branch.sha}:.quill.md/envs`);
		expect(files).toEqual([
			{ path: '.quill.md/config.json', content: '{}', sha: 'csha' },
			{ path: '.quill.md/envs/es/prod/issues/open/0001-hola.md', content: '# Hola', sha: 'blobsha' }
		]);
	});

	it('GitHubProvider.fetchAll (REST fallback when unauthenticated) includes .quill.md/envs/', async () => {
		const provider = new GitHubProvider();
		const branch = { sha: 'a'.repeat(40), treeSha: 'b'.repeat(40) };

		vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
			const url = decodeURIComponent(typeof input === 'string' ? input : (input as URL).toString());
			if (url.includes('/git/trees/')) {
				return Promise.resolve(
					new Response(
						JSON.stringify({
							tree: [
								{ path: '.quill.md/config.json', type: 'blob', sha: 'csha' },
								{ path: '.quill.md/envs/es/issues/open/1-hola.md', type: 'blob', sha: 'esha' },
								{ path: 'README.md', type: 'blob', sha: 'rsha' }
							]
						}),
						{ status: 200, headers: { 'Content-Type': 'application/json' } }
					)
				);
			}
			if (url.includes('/contents/.quill.md/config.json')) {
				return Promise.resolve(
					new Response(JSON.stringify({ type: 'file', content: btoa('{}') }), {
						status: 200,
						headers: { 'Content-Type': 'application/json' }
					})
				);
			}
			if (url.includes('/contents/.quill.md/envs/es/issues/open/1-hola.md')) {
				return Promise.resolve(
					new Response(JSON.stringify({ type: 'file', content: btoa('# Hola') }), {
						status: 200,
						headers: { 'Content-Type': 'application/json' }
					})
				);
			}
			return Promise.resolve(new Response('{}', { status: 404 }));
		});

		const files = await provider.fetchAll(
			provider.parseUrl(new URL('https://github.com/acme/widgets')),
			branch,
			''
		);

		expect(files).toEqual([
			{ path: '.quill.md/config.json', content: '{}', sha: 'csha' },
			{ path: '.quill.md/envs/es/issues/open/1-hola.md', content: '# Hola', sha: 'esha' }
		]);
	});

	it('GitLabProvider.fetchAll includes .quill.md/envs/ blobs', async () => {
		const provider = new GitLabProvider();
		const branch = { sha: 'a'.repeat(40), treeSha: '' };

		vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
			const url = typeof input === 'string' ? input : (input as URL).toString();
			if (url.includes('/repository/tree')) {
				return Promise.resolve(
					new Response(
						JSON.stringify([
							{
								id: 'csha',
								name: 'config.json',
								type: 'blob',
								path: '.quill.md/config.json',
								mode: '100644'
							},
							{
								id: 'esha',
								name: '1-hola.md',
								type: 'blob',
								path: '.quill.md/envs/es/issues/open/1-hola.md',
								mode: '100644'
							}
						]),
						{ status: 200, headers: { 'Content-Type': 'application/json' } }
					)
				);
			}
			if (url.includes('config.json')) {
				return Promise.resolve(new Response('{}', { status: 200 }));
			}
			return Promise.resolve(new Response('# Hola', { status: 200 }));
		});

		const files = await provider.fetchAll(
			provider.parseUrl(new URL('https://gitlab.com/acme/widgets')),
			branch,
			'gl-pat'
		);

		expect(files).toEqual([
			{ path: '.quill.md/config.json', content: '{}', sha: 'csha' },
			{ path: '.quill.md/envs/es/issues/open/1-hola.md', content: '# Hola', sha: 'esha' }
		]);
	});
});
