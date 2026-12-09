import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withProjectGit, allowedPath } from './team-git.js';

test('commits the configured subtree and rejects stale snapshots', async (t) => {
	const dir = await mkdtemp(join(tmpdir(), 'quill-upstream-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	execFileSync('git', ['init', '--bare', '--quiet', dir]);
	const sync = (fn) => withProjectGit(dir, '', fn);
	const empty = await sync((git) => git.snapshot());
	const changes = [{ action: 'upsert', path: '.quill.md/issues/open/a.md', content: 'hello' }];
	const result = await sync((git) =>
		git.commit(empty.sha, changes, 'Update', 'editor@example.org', () => {})
	);
	const snapshot = await sync((git) => git.snapshot());
	assert.equal(snapshot.sha, result.commitSha);
	assert.equal(snapshot.files[0].content, 'hello');
	const second = await sync((git) =>
		git.commit(
			snapshot.sha,
			[{ action: 'upsert', path: changes[0].path, content: 'second' }],
			'Edit',
			'editor@example.org',
			() => {}
		)
	);
	assert.equal((await sync((git) => git.snapshot())).sha, second.commitSha);
	await withProjectGit(
		dir,
		'',
		async (git) => {
			const blank = await git.snapshot();
			assert.equal(blank.files.length, 0);
			await git.commit(blank.sha, changes, 'On selected branch', 'editor@example.org', () => {});
		},
		'team/planning'
	);
	assert.notEqual(
		execFileSync('git', ['--git-dir', dir, 'rev-parse', 'refs/heads/team/planning'], {
			encoding: 'utf8'
		}).trim(),
		second.commitSha
	);
	await assert.rejects(
		sync((git) => git.commit(empty.sha, changes, 'Update', 'editor@example.org', () => {})),
		{ status: 409 }
	);
	assert.equal(allowedPath('editor', '.quill.md/config.json'), false);
	assert.equal(allowedPath('admin', '.quill.md/../README.md'), false);
	assert.equal(allowedPath('reader', changes[0].path), false);
});
