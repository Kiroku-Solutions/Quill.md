import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('Quill MCP runs the project and issue lifecycle over stdio', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quill-mcp-'));
	const client = new Client({ name: 'quill-integration-test', version: '1.0.0' });
	const env = Object.fromEntries(
		Object.entries(process.env).filter(([key]) => !key.startsWith('QUILL_REMOTE_'))
	);
	const transport = new StdioClientTransport({
		command: process.execPath,
		args: [fileURLToPath(new URL('./dist/index.js', import.meta.url)), root],
		stderr: 'pipe',
		env
	});

	async function call(tool, args = {}, expectedError) {
		const result = await client.callTool({ name: `quill_${tool}`, arguments: args });
		if (expectedError) {
			assert.equal(result.isError, true, JSON.stringify(result));
			assert.equal(JSON.parse(result.content[0].text).code, expectedError, JSON.stringify(result));
		} else {
			assert.notEqual(result.isError, true, JSON.stringify(result));
		}
		return result.structuredContent;
	}

	try {
		await client.connect(transport);
		const { tools } = await client.listTools();
		assert.ok(tools.every((tool) => tool.outputSchema && tool.annotations));
		await call('get_project', {}, 'NOT_INITIALIZED');
		await call('list_issues', {}, 'NOT_INITIALIZED');
		await call('init_preset', { presetId: 'unknown' }, 'INVALID_INPUT');
		await call('init_preset', { presetId: 'scrum' });
		const configPath = join(root, '.quill.md', 'config.json');
		const config = await readFile(configPath, 'utf8');
		await call('init_preset', { presetId: 'scrum' }, 'ALREADY_EXISTS');
		assert.equal(await readFile(configPath, 'utf8'), config);

		const project = await call('get_project');
		const done = project.statuses.find((status) => status.category === 'done').id;
		const catalog = await client.readResource({ uri: 'quill://workspace/project' });
		assert.ok(catalog.contents.length);
		await call('create_template', {
			template: {
				id: 'integration-task',
				name: 'Integration task',
				icon: 'circle',
				color: '#555555',
				default_status: project.defaultStatus,
				fields: [],
				sections: [{ id: 1, key: 'purpose', name: 'Purpose', obligatory: true, default: '' }]
			}
		});

		const initial = await call('create_issue', {
			title_text: 'First issue',
			issueType: 'integration-task',
			sections: { purpose: 'Keep this content.' }
		});
		const rootIssue = await call('create_issue', {
			title_text: 'Blocked issue',
			issueType: 'integration-task',
			sections: { purpose: 'Find this by text.' },
			relations: [{ type: 'depends_on', id: '#' + initial.displayId }]
		});
		const page = await call('list_issues', { limit: 1, issueType: 'integration-task' });
		assert.equal(page.total, 2);
		assert.equal(page.nextCursor, 1);
		assert.equal(
			(await call('list_issues', { q: 'Find this by text' })).issues[0].id,
			rootIssue.id
		);
		assert.deepEqual((await call('get_issue_graph', { issueId: rootIssue.id })).blockerIds, [
			initial.id
		]);

		// A legacy Windows checkout can contain CRLF and filenames unrelated to the canonical ID.
		const source = join(root, initial.path);
		const renamed = join(dirname(source), 'legacy.md');
		await writeFile(renamed, (await readFile(source, 'utf8')).replaceAll('\n', '\r\n'));
		await rm(source);
		assert.equal(
			(await call('list_issues', { q: 'First issue' })).issues[0].issueType,
			'integration-task'
		);
		const legacy = await call('read_issue', { issueId: initial.id });
		const changed = await call('update_issue', {
			issueId: legacy.id,
			expectedRevision: legacy.revision,
			patch: { status: done }
		});
		assert.match(changed.path, /\/closed\//);
		const readBack = await call('read_issue', { issueId: initial.id });
		assert.equal(readBack.integrityWarning, false);
		assert.deepEqual(readBack.sections, [{ name: 'Purpose', markdown: 'Keep this content.' }]);
		await call(
			'update_issue',
			{ issueId: legacy.id, expectedRevision: legacy.revision, patch: { status: done } },
			'REVISION_CONFLICT'
		);
		await assert.rejects(readFile(renamed), { code: 'ENOENT' });

		const trashed = await call('trash_issue', {
			issueId: rootIssue.id,
			expectedRevision: rootIssue.revision
		});
		assert.equal((await call('list_trashed_issues')).issues[0].id, rootIssue.id);
		await call('restore_issue', {
			trashPath: trashed.trashPath,
			expectedRevision: trashed.revision
		});
		assert.equal((await call('list_trashed_issues')).total, 0);

		const wiki = await call('create_wiki_page', {
			title: 'architecture/Overview',
			content: 'First version'
		});
		await call(
			'create_wiki_page',
			{ title: 'architecture/Overview', content: 'Replacement' },
			'ALREADY_EXISTS'
		);
		const wikiRead = await call('read_document', { kind: 'wiki', path: wiki.path });
		assert.equal(wikiRead.content.trim(), 'First version');
		await call('update_document', {
			kind: 'wiki',
			path: wiki.path,
			expectedRevision: wikiRead.revision,
			content: 'Second version'
		});
		await call(
			'update_document',
			{
				kind: 'wiki',
				path: wiki.path,
				expectedRevision: wikiRead.revision,
				content: 'Stale version'
			},
			'REVISION_CONFLICT'
		);

		const otherRoot = join(root, 'other-project');
		await mkdir(otherRoot);
		const denied = await client.callTool({
			name: 'quill_get_project',
			arguments: { projectDir: otherRoot }
		});
		assert.equal(denied.isError, true);
	} finally {
		await client.close();
		await rm(root, { recursive: true, force: true });
	}
});
