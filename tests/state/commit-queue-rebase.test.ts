import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	RemoteAuthError,
	RemoteCommitRejectedError,
	RemoteConflictError,
	RemoteFetchError,
	getProvider,
	type ParsedRepo,
	type RepoProvider
} from '$lib/adapters';
import { createCommitQueueStore, type CommitQueueStore, type QueueState } from '$lib/state';

const PARSED: ParsedRepo = {
	providerId: 'github',
	owner: 'acme',
	repo: 'widgets',
	baseUrl: 'https://api.github.com',
	canonicalUrl: 'https://github.com/acme/widgets'
};

function makeSession(parentSha = 'tip-1'): QueueState {
	return {
		providerId: 'github',
		parsed: PARSED,
		editBranch: 'quill-md',
		author: { name: 'Alice', email: 'alice@example.com' },
		pat: 'ghp_test1234567890abcdefghij',
		parentSha
	};
}

describe('CommitQueueStore — optimistic concurrency auto-rebase & conflict resolution', () => {
	let provider: RepoProvider;
	let queue: CommitQueueStore;

	beforeEach(() => {
		const resolved = getProvider('github');
		if (!resolved) throw new Error('github provider not registered');
		provider = resolved;
		queue = createCommitQueueStore();
		queue.start(makeSession('tip-1'));
	});

	afterEach(() => {
		queue.stop();
		vi.restoreAllMocks();
	});

	it('does not restore an old project when its in-flight commit finishes', async () => {
		let complete!: () => void;
		const commit = vi
			.spyOn(provider, 'commitBatch')
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						complete = () => resolve({ commitSha: 'old-finished', perFileShas: {} });
					})
			)
			.mockResolvedValue({ commitSha: 'new-finished', perFileShas: {} });
		const change = { path: '.quill.md/issues/a.md', description: 'save', content: 'one' };
		queue.enqueue(change);
		const previous = queue.flushNow('old');
		queue.stop();
		queue.start(makeSession('new-project'));
		queue.enqueue(change);
		complete();
		await previous;
		await queue.flushNow('new');
		expect(commit.mock.calls[1]?.[0].parentSha).toBe('new-project');
	});

	it('keeps the original parent of team edits queued before a refresh', async () => {
		const call = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(Response.json({ commitSha: 'next', perFileShas: {} }));
		queue.start({ ...makeSession('old'), teamProject: 'team' });
		queue.enqueue({ path: '.quill.md/issues/a.md', description: 'save', content: 'local' });
		queue.setSession({ ...makeSession('new'), teamProject: 'team' });
		await queue.flushNow('save');
		expect(JSON.parse(String(call.mock.calls[0]?.[1]?.body)).parentSha).toBe('old');
	});

	it('auto-rebases transparently when branch tip moved on unrelated files', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(
				new RemoteCommitRejectedError('Expected branch to point to "tip-1"', { status: 422 })
			)
			.mockResolvedValueOnce({ commitSha: 'tip-3', perFileShas: {} });

		const getBranchSpy = vi
			.spyOn(provider, 'getBranch')
			.mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });

		const fetchAllSpy = vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'original', sha: 'blob-1' },
			{ path: '.quill.md/issues/0002.md', content: 'remote peer edit', sha: 'blob-2-new' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'my local edit',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});

		await queue.flushNow('chore: save 0001');

		expect(commitSpy).toHaveBeenCalledTimes(2);
		expect(commitSpy.mock.calls[0]?.[0].parentSha).toBe('tip-1');
		expect(commitSpy.mock.calls[1]?.[0].parentSha).toBe('tip-2');
		expect(getBranchSpy).toHaveBeenCalledTimes(1);
		expect(fetchAllSpy).toHaveBeenCalledTimes(1);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
		expect(queue.lastFlushAt).not.toBeNull();
		expect(queue.lastAutoRebaseAt).not.toBeNull();
	});

	it('surfaces structured file conflicts and preserves queue when the same file changed remotely', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }));

		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'their version', sha: 'blob-1-remote' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'my version',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});

		await queue.flushNow('chore: save 0001');

		expect(commitSpy).toHaveBeenCalledTimes(1);
		expect(queue.depth).toBe(1);
		expect(queue.lastError).toBeInstanceOf(RemoteConflictError);
		expect(queue.lastAutoRebaseAt).toBeNull();
		expect(queue.conflicts).toEqual([
			{
				path: '.quill.md/issues/0001.md',
				localContent: 'my version',
				remoteContent: 'their version',
				expectedSha: 'blob-1',
				remoteSha: 'blob-1-remote',
				isDelete: false
			}
		]);
	});

	it('falls back cleanly to RemoteConflictError when tip-fetch fails during rebase', async () => {
		vi.spyOn(provider, 'commitBatch').mockRejectedValueOnce(
			new RemoteFetchError('Conflict', { status: 409 })
		);
		vi.spyOn(provider, 'getBranch').mockRejectedValueOnce(new Error('Network down'));

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'my version',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});

		await queue.flushNow('chore: save 0001');

		expect(queue.lastError).toBeInstanceOf(RemoteConflictError);
		expect(queue.conflicts).toEqual([]);
		expect(queue.depth).toBe(1);
		expect(queue.flushing).toBe(false);
	});

	it('does not attempt rebase on non-conflict errors like RemoteAuthError', async () => {
		const authErr = new RemoteAuthError('Bad PAT');
		vi.spyOn(provider, 'commitBatch').mockRejectedValueOnce(authErr);
		const getBranchSpy = vi.spyOn(provider, 'getBranch');
		const fetchAllSpy = vi.spyOn(provider, 'fetchAll');

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'my version',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});

		await queue.flushNow('chore: save 0001');

		expect(getBranchSpy).not.toHaveBeenCalled();
		expect(fetchAllSpy).not.toHaveBeenCalled();
		expect(queue.lastError).toBe(authErr);
		expect(queue.conflicts).toEqual([]);
		expect(queue.depth).toBe(1);
	});

	it('resolveConflict("keep_theirs") drops the queued file and clears lastError when last conflict resolves', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }));
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'their version', sha: 'blob-1-remote' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'my version',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		await queue.flushNow('chore: save 0001');
		expect(queue.conflicts).toHaveLength(1);

		await queue.resolveConflict('.quill.md/issues/0001.md', 'keep_theirs');

		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
		expect(commitSpy).toHaveBeenCalledTimes(1);
	});

	it('resolveConflict("keep_mine") updates expectedSha and flushes on top of latest parentSha', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }))
			.mockResolvedValueOnce({ commitSha: 'tip-3', perFileShas: {} });
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'their version', sha: 'blob-1-remote' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'my version',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		await queue.flushNow('chore: save 0001');

		await queue.resolveConflict('.quill.md/issues/0001.md', 'keep_mine');

		expect(commitSpy).toHaveBeenCalledTimes(2);
		expect(commitSpy.mock.calls[1]?.[0].parentSha).toBe('tip-2');
		expect(commitSpy.mock.calls[1]?.[0].message).toBe(
			'chore(quill.md): resolve sync conflict (keep local)'
		);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
	});

	it('resolves multi-file conflicts incrementally before flushing once', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 412 }))
			.mockResolvedValueOnce({ commitSha: 'tip-3', perFileShas: {} });
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'remote 1', sha: 'blob-1-r' },
			{ path: '.quill.md/issues/0002.md', content: 'remote 2', sha: 'blob-2-r' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'local 1',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		queue.enqueue({
			path: '.quill.md/issues/0002.md',
			content: 'local 2',
			expectedSha: 'blob-2',
			description: 'update 0002'
		});
		await queue.flushNow('chore: batch');
		expect(queue.conflicts).toHaveLength(2);

		// Resolve first conflict with keep_mine: updates expectedSha, waits for second conflict.
		await queue.resolveConflict('.quill.md/issues/0001.md', 'keep_mine');
		expect(commitSpy).toHaveBeenCalledTimes(1);
		expect(queue.conflicts).toHaveLength(1);
		expect(queue.pendingSnapshot()[0]?.expectedSha).toBe('blob-1-r');

		// Resolve second conflict with keep_mine: triggers single flush with both files.
		await queue.resolveConflict('.quill.md/issues/0002.md', 'keep_mine');
		expect(commitSpy).toHaveBeenCalledTimes(2);
		expect(commitSpy.mock.calls[1]?.[0].changes).toHaveLength(2);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
	});

	it('resolveAllConflicts("keep_theirs") drops all conflicting files without committing', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }));
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'remote 1', sha: 'blob-1-r' },
			{ path: '.quill.md/issues/0002.md', content: 'remote 2', sha: 'blob-2-r' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'local 1',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		queue.enqueue({
			path: '.quill.md/issues/0002.md',
			content: 'local 2',
			expectedSha: 'blob-2',
			description: 'update 0002'
		});
		await queue.flushNow('chore: batch');

		await queue.resolveAllConflicts('keep_theirs');

		expect(commitSpy).toHaveBeenCalledTimes(1);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
	});

	it('resolveAllConflicts("keep_mine") updates all expectedShas and flushes in one batch', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }))
			.mockResolvedValueOnce({ commitSha: 'tip-3', perFileShas: {} });
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'remote 1', sha: 'blob-1-r' },
			{ path: '.quill.md/issues/0002.md', content: 'remote 2', sha: 'blob-2-r' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'local 1',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		queue.enqueue({
			path: '.quill.md/issues/0002.md',
			content: 'local 2',
			expectedSha: 'blob-2',
			description: 'update 0002'
		});
		await queue.flushNow('chore: batch');

		await queue.resolveAllConflicts('keep_mine');

		expect(commitSpy).toHaveBeenCalledTimes(2);
		expect(commitSpy.mock.calls[1]?.[0].parentSha).toBe('tip-2');
		expect(commitSpy.mock.calls[1]?.[0].changes).toHaveLength(2);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
	});

	it('resolveConflict("keep_theirs") flushes remaining non-conflicting queued writes once conflicts clear', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }))
			.mockResolvedValueOnce({ commitSha: 'tip-3', perFileShas: {} });
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([
			{ path: '.quill.md/issues/0001.md', content: 'remote 1', sha: 'blob-1-r' },
			{ path: '.quill.md/issues/0002.md', content: 'unchanged 2', sha: 'blob-2' }
		]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'local 1',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		queue.enqueue({
			path: '.quill.md/issues/0002.md',
			content: 'local 2 (clean)',
			expectedSha: 'blob-2',
			description: 'update 0002'
		});
		await queue.flushNow('chore: batch');
		expect(queue.conflicts).toHaveLength(1);
		expect(queue.depth).toBe(2);

		await queue.resolveConflict('.quill.md/issues/0001.md', 'keep_theirs');

		expect(commitSpy).toHaveBeenCalledTimes(2);
		expect(commitSpy.mock.calls[1]?.[0].changes).toEqual([
			{ action: 'upsert', path: '.quill.md/issues/0002.md', content: 'local 2 (clean)' }
		]);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
		expect(queue.lastError).toBeNull();
	});

	it('resolveConflict("keep_mine") sets expectedSha to null when remote deleted the file', async () => {
		const commitSpy = vi
			.spyOn(provider, 'commitBatch')
			.mockRejectedValueOnce(new RemoteFetchError('Conflict', { status: 409 }))
			.mockResolvedValueOnce({ commitSha: 'tip-3', perFileShas: {} });
		vi.spyOn(provider, 'getBranch').mockResolvedValueOnce({ sha: 'tip-2', treeSha: 'tree-2' });
		vi.spyOn(provider, 'fetchAll').mockResolvedValueOnce([]);

		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'local edit on deleted file',
			expectedSha: 'blob-1',
			description: 'update 0001'
		});
		await queue.flushNow('chore: save 0001');
		expect(queue.conflicts[0]?.remoteSha).toBeNull();

		await queue.resolveConflict('.quill.md/issues/0001.md', 'keep_mine');

		expect(commitSpy).toHaveBeenCalledTimes(2);
		expect(queue.depth).toBe(0);
		expect(queue.conflicts).toEqual([]);
	});

	it('coalescing rapid writes on the same path preserves the original base expectedSha', () => {
		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'v1',
			expectedSha: 'blob-base',
			description: 'update 1'
		});
		queue.enqueue({
			path: '.quill.md/issues/0001.md',
			content: 'v2',
			expectedSha: 'blob-optimistic-v1',
			description: 'update 2'
		});

		const snap = queue.pendingSnapshot();
		expect(snap).toHaveLength(1);
		expect(snap[0]?.content).toBe('v2');
		expect(snap[0]?.expectedSha).toBe('blob-base');
	});
});
