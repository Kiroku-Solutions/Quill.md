import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { TeamError } from './team-access.js';

const empty = '0'.repeat(40);
import { quillPath, sharedPath, validBranch } from './team-paths.js';
export { allowedPath } from './team-paths.js';
export async function withProjectGit(repository, token, work, branch = 'quill-md') {
	if (!validBranch(branch)) throw new TeamError(400);
	const ref = 'refs/heads/' + branch;
	const cwd = await mkdtemp(join(tmpdir(), 'quill-sync-'));
	const env = {
		PATH: process.env.PATH,
		SystemRoot: process.env.SystemRoot,
		TEMP: process.env.TEMP,
		TMP: process.env.TMP,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_CONFIG_GLOBAL: join(cwd, 'empty-gitconfig'),
		GIT_TERMINAL_PROMPT: '0',
		GIT_CONFIG_COUNT: '2',
		GIT_CONFIG_KEY_0: 'http.followRedirects',
		GIT_CONFIG_VALUE_0: 'false',
		GIT_CONFIG_KEY_1: 'credential.helper',
		GIT_CONFIG_VALUE_1: ''
	};
	if (token) {
		const user = repository.startsWith('https://github.com/') ? 'x-access-token' : 'oauth2';
		env.GIT_CONFIG_COUNT = '3';
		env.GIT_CONFIG_KEY_2 = 'http.extraHeader';
		env.GIT_CONFIG_VALUE_2 =
			'Authorization: Basic ' + Buffer.from(user + ':' + token).toString('base64');
	}
	function git(args, input, encoding = 'utf8') {
		return new Promise((resolve, reject) => {
			const child = execFile(
				'git',
				args,
				{
					cwd,
					env,
					timeout: 60000,
					maxBuffer: 16 * 1024 * 1024,
					windowsHide: true,
					encoding
				},
				(err, out) => {
					if (err) reject(new TeamError(502));
					else resolve(out);
				}
			);
			child.stdin.on('error', () => {});
			child.stdin.end(input);
		});
	}
	try {
		await git(['init', '--bare', '--quiet']);
		let sha = empty;
		const listed = await git(['ls-remote', '--heads', repository, ref]);
		if (listed.trim()) {
			await git(['fetch', '--quiet', '--depth=1', '--no-tags', repository, ref]);
			sha = (await git(['rev-parse', 'FETCH_HEAD'])).trim();
		}
		return await work({
			async snapshot(root = null) {
				if (sha === empty) return { sha, files: [] };
				const rows = (await git(['ls-tree', '-rz', '--full-tree', sha, '--', '.quill.md/']))
					.split('\0')
					.filter(Boolean);
				const blobs = [];
				for (const row of rows) {
					const match = /^100(?:644|755) blob ([a-f0-9]{40,64})\t([^\0]+)$/.exec(row);
					if (!match || !sharedPath(match[2], root)) continue;
					blobs.push({ path: match[2], sha: match[1] });
				}
				const packed = await git(
					['cat-file', '--batch'],
					blobs.map((blob) => blob.sha + '\n').join(''),
					'buffer'
				);
				let offset = 0;
				const files = blobs.map((blob) => {
					const line = packed.indexOf(10, offset);
					const size = Number(packed.toString('ascii', offset, line).split(' ')[2]);
					const content = packed.toString('utf8', line + 1, line + 1 + size);
					offset = line + size + 2;
					return { ...blob, content };
				});
				return { sha, files };
			},
			async commit(parent, changes, message, email, authorize) {
				if (parent !== sha) throw new TeamError(409);
				if (sha !== empty) await git(['read-tree', sha]);
				const entries = [];
				for (const change of changes) {
					if (!quillPath(change.path)) throw new TeamError(400);
					if (change.action === 'delete') entries.push('0 ' + empty + '\t' + change.path);
					else {
						const blob = (await git(['hash-object', '-w', '--stdin'], change.content)).trim();
						entries.push('100644 ' + blob + '\t' + change.path);
					}
				}
				await git(['update-index', '-z', '--index-info'], entries.join('\0') + '\0');
				const tree = (await git(['write-tree'])).trim();
				env.GIT_AUTHOR_NAME = email;
				env.GIT_AUTHOR_EMAIL = email;
				env.GIT_COMMITTER_NAME = 'Quill';
				env.GIT_COMMITTER_EMAIL = 'sync@quill.invalid';
				const commitSha = (
					await git(['commit-tree', tree, ...(sha === empty ? [] : ['-p', sha])], message)
				).trim();
				authorize();
				try {
					await git([
						'push',
						'--quiet',
						'--force-with-lease=' + ref + ':' + (sha === empty ? '' : sha),
						repository,
						commitSha + ':' + ref
					]);
				} catch (err) {
					const tip =
						(await git(['ls-remote', '--heads', repository, ref])).split(/\s/)[0] || empty;
					if (tip !== sha) throw new TeamError(409);
					throw err;
				}
				return { commitSha, perFileShas: {} };
			}
		});
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
}
