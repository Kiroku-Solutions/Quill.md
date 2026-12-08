import { describe, expect, it } from 'vitest';
import {
	FsaPermissionError,
	MemoryFsAdapter,
	RemoteAuthError,
	RemoteCommitRejectedError,
	RemoteConflictError,
	RemoteFetchError,
	type ReadOnlyDirectoryAdapter,
	type RemoteFile
} from '$lib/adapters';
import type { QueuedWrite } from '$lib/state/commit-queue.svelte';
import {
	LocalConflictError,
	assertNoLocalDiskConflict,
	evaluateRebase,
	isBranchTipConflictError
} from './conflict-resolver';
import { computeIntegrityHash } from './integrity';

function makeWrite(overrides: Partial<QueuedWrite> & { path: string }): QueuedWrite {
	return {
		content: 'local body',
		description: `update ${overrides.path}`,
		...overrides
	};
}

function makeRemote(path: string, content: string, sha: string): RemoteFile {
	return { path, content, sha };
}

describe('evaluateRebase', () => {
	it('returns clean_rebase when remote only touched unrelated files', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0001.md',
				content: 'local edit',
				expectedSha: 'blob-1'
			})
		];
		const remoteFiles: RemoteFile[] = [
			makeRemote('.quill.md/issues/0001.md', 'original', 'blob-1'),
			makeRemote('.quill.md/issues/0002.md', 'someone else edited this', 'blob-2-new')
		];

		const res = evaluateRebase(queued, remoteFiles, 'tip-2');
		expect(res).toEqual({ kind: 'clean_rebase', newParentSha: 'tip-2' });
	});

	it('returns clean_rebase for a new file absent on the remote', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0003.md',
				content: 'brand new issue',
				expectedSha: null
			})
		];
		const remoteFiles: RemoteFile[] = [makeRemote('.quill.md/issues/0001.md', 'old', 'blob-1')];

		const res = evaluateRebase(queued, remoteFiles, 'tip-2');
		expect(res).toEqual({ kind: 'clean_rebase', newParentSha: 'tip-2' });
	});

	it('returns clean_rebase when new file exists remotely with identical content', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0003.md',
				content: 'identical content',
				expectedSha: undefined
			})
		];
		const remoteFiles: RemoteFile[] = [
			makeRemote('.quill.md/issues/0003.md', 'identical content', 'blob-3')
		];

		const res = evaluateRebase(queued, remoteFiles, 'tip-2');
		expect(res).toEqual({ kind: 'clean_rebase', newParentSha: 'tip-2' });
	});

	it('returns clean_rebase when both local and remote deleted the same file', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0001.md',
				delete: true,
				expectedSha: 'blob-1',
				previousSha: 'blob-1'
			})
		];

		const res = evaluateRebase(queued, [], 'tip-2');
		expect(res).toEqual({ kind: 'clean_rebase', newParentSha: 'tip-2' });
	});

	it('detects file_conflict when remote modified a queued file with a different sha', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0001.md',
				content: 'my version',
				expectedSha: 'blob-1'
			}),
			makeWrite({
				path: '.quill.md/issues/0002.md',
				content: 'clean edit',
				expectedSha: 'blob-2'
			})
		];
		const remoteFiles: RemoteFile[] = [
			makeRemote('.quill.md/issues/0001.md', 'their version', 'blob-1-changed'),
			makeRemote('.quill.md/issues/0002.md', 'unchanged', 'blob-2')
		];

		const res = evaluateRebase(queued, remoteFiles, 'tip-2');
		expect(res).toEqual({
			kind: 'file_conflict',
			newParentSha: 'tip-2',
			conflicts: [
				{
					path: '.quill.md/issues/0001.md',
					localContent: 'my version',
					remoteContent: 'their version',
					expectedSha: 'blob-1',
					remoteSha: 'blob-1-changed',
					isDelete: false
				}
			]
		});
	});

	it('detects file_conflict when remote deleted a file being updated locally', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0001.md',
				content: 'my updated draft',
				expectedSha: 'blob-1'
			})
		];

		const res = evaluateRebase(queued, [], 'tip-2');
		expect(res).toEqual({
			kind: 'file_conflict',
			newParentSha: 'tip-2',
			conflicts: [
				{
					path: '.quill.md/issues/0001.md',
					localContent: 'my updated draft',
					remoteContent: '',
					expectedSha: 'blob-1',
					remoteSha: null,
					isDelete: false
				}
			]
		});
	});

	it('detects file_conflict when new file collides with different remote content', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0003.md',
				content: 'my new file',
				expectedSha: null
			})
		];
		const remoteFiles: RemoteFile[] = [
			makeRemote('.quill.md/issues/0003.md', 'remote new file', 'blob-3')
		];

		const res = evaluateRebase(queued, remoteFiles, 'tip-2');
		expect(res).toEqual({
			kind: 'file_conflict',
			newParentSha: 'tip-2',
			conflicts: [
				{
					path: '.quill.md/issues/0003.md',
					localContent: 'my new file',
					remoteContent: 'remote new file',
					expectedSha: null,
					remoteSha: 'blob-3',
					isDelete: false
				}
			]
		});
	});

	it('detects file_conflict when deleting a file modified remotely', () => {
		const queued: QueuedWrite[] = [
			makeWrite({
				path: '.quill.md/issues/0001.md',
				content: undefined,
				delete: true,
				previousSha: 'blob-1'
			})
		];
		const remoteFiles: RemoteFile[] = [
			makeRemote('.quill.md/issues/0001.md', 'remote edit', 'blob-1-v2')
		];

		const res = evaluateRebase(queued, remoteFiles, 'tip-2');
		expect(res).toEqual({
			kind: 'file_conflict',
			newParentSha: 'tip-2',
			conflicts: [
				{
					path: '.quill.md/issues/0001.md',
					localContent: '',
					remoteContent: 'remote edit',
					expectedSha: 'blob-1',
					remoteSha: 'blob-1-v2',
					isDelete: true
				}
			]
		});
	});
});

describe('isBranchTipConflictError', () => {
	it('returns true for RemoteConflictError', () => {
		expect(isBranchTipConflictError(new RemoteConflictError('a.md', 'sha1'))).toBe(true);
	});

	it('returns true for HTTP 409 and 412 statuses', () => {
		expect(isBranchTipConflictError(new RemoteFetchError('Conflict', { status: 409 }))).toBe(true);
		expect(
			isBranchTipConflictError(new RemoteCommitRejectedError('Precondition', { status: 412 }))
		).toBe(true);
		expect(isBranchTipConflictError({ status: 409, message: 'conflict' })).toBe(true);
	});

	it('returns true for GitHub GraphQL and GitLab branch tip conflict messages', () => {
		const messages = [
			'GraphQL error: expectedHeadOid is stale',
			'Expected branch to point to "abc123" but was "def456"',
			'Updates were rejected: non-fast-forward',
			'reference already exists on remote',
			'fatal: cannot lock ref refs/heads/quill-md',
			'GitLab error: invalid start_sha for branch'
		];
		for (const msg of messages) {
			expect(isBranchTipConflictError(new RemoteCommitRejectedError(msg, { status: 422 }))).toBe(
				true
			);
		}
	});

	it('detects conflict errors wrapped in cause', () => {
		const outer = new RemoteFetchError('Commit failed', {
			cause: new Error('Expected branch to point to abc')
		});
		expect(isBranchTipConflictError(outer)).toBe(true);
	});

	it('returns false for non-conflict errors and non-objects', () => {
		expect(isBranchTipConflictError(new RemoteAuthError())).toBe(false);
		expect(isBranchTipConflictError(new RemoteFetchError('Server error', { status: 500 }))).toBe(
			false
		);
		expect(isBranchTipConflictError(new Error('Network timeout'))).toBe(false);
		expect(isBranchTipConflictError(null)).toBe(false);
		expect(isBranchTipConflictError('409')).toBe(false);
	});
});

describe('assertNoLocalDiskConflict', () => {
	it('returns immediately when expectedIntegrityHash is null', async () => {
		const fs = new MemoryFsAdapter({
			files: {
				'.quill.md/issues/0001.md': '---\nintegrity_hash: "sha256:disk"\n---\nbody\n'
			}
		});
		await expect(
			assertNoLocalDiskConflict(fs, '.quill.md/issues/0001.md', null)
		).resolves.toBeUndefined();
	});

	it('returns without error when file does not exist on disk yet', async () => {
		const fs = new MemoryFsAdapter();
		await expect(
			assertNoLocalDiskConflict(fs, '.quill.md/issues/new.md', 'sha256:abc')
		).resolves.toBeUndefined();
	});

	it('returns without error when disk integrity_hash and computed content hash match expectedIntegrityHash', async () => {
		const canonical = '---\nid: "0001"\n---\nbody\n';
		const hash = await computeIntegrityHash(canonical);
		const fs = new MemoryFsAdapter({
			files: {
				'.quill.md/issues/0001.md': `---\nid: "0001"\nintegrity_hash: "${hash}"\n---\nbody\n`
			}
		});
		await expect(
			assertNoLocalDiskConflict(fs, '.quill.md/issues/0001.md', hash)
		).resolves.toBeUndefined();
	});

	it('throws LocalConflictError when external text editor changes content without updating integrity_hash', async () => {
		const canonical = '---\nid: "0001"\n---\noriginal body\n';
		const hash = await computeIntegrityHash(canonical);
		const fs = new MemoryFsAdapter({
			files: {
				'.quill.md/issues/0001.md': `---\nid: "0001"\nintegrity_hash: "${hash}"\n---\nexternally edited body\n`
			}
		});

		await expect(
			assertNoLocalDiskConflict(fs, '.quill.md/issues/0001.md', hash)
		).rejects.toBeInstanceOf(LocalConflictError);
	});

	it('throws LocalConflictError when disk integrity_hash differs', async () => {
		const fs = new MemoryFsAdapter({
			files: {
				'.quill.md/issues/0001.md': '---\nid: "0001"\nintegrity_hash: "sha256:disk-v2"\n---\nbody\n'
			}
		});

		let caught: unknown = null;
		try {
			await assertNoLocalDiskConflict(fs, '.quill.md/issues/0001.md', 'sha256:loaded-v1');
		} catch (err) {
			caught = err;
		}

		expect(caught).toBeInstanceOf(LocalConflictError);
		const conflict = caught as LocalConflictError;
		expect(conflict.path).toBe('.quill.md/issues/0001.md');
		expect(conflict.expectedHash).toBe('sha256:loaded-v1');
		expect(conflict.actualHash).toBe('sha256:disk-v2');
	});

	it('falls back to regex when YAML frontmatter is malformed', async () => {
		const fs = new MemoryFsAdapter({
			files: {
				'.quill.md/issues/0001.md':
					'---\ntitle: [unterminated\nintegrity_hash: "sha256:other"\n---\nbody\n'
			}
		});

		await expect(
			assertNoLocalDiskConflict(fs, '.quill.md/issues/0001.md', 'sha256:expected')
		).rejects.toBeInstanceOf(LocalConflictError);
	});

	it('rethrows non-not-found adapter errors', async () => {
		const failingAdapter: ReadOnlyDirectoryAdapter = {
			readTextFile: async () => {
				throw new FsaPermissionError('repo');
			},
			listDirectory: async () => []
		};

		await expect(
			assertNoLocalDiskConflict(failingAdapter, '.quill.md/issues/0001.md', 'sha256:abc')
		).rejects.toBeInstanceOf(FsaPermissionError);
	});
});
