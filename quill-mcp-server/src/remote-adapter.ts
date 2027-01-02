import {
	assertNoControlChars,
	type DirectoryEntry,
	type WritableDirectoryAdapter
} from '../../src/lib/adapters/directory-adapter.ts';
import {
	AdapterNotFoundError,
	AdapterValidationError,
	RemoteBranchMissingError
} from '../../src/lib/adapters/errors.ts';
import { detectProvider } from '../../src/lib/adapters/providers/detect.ts';
import type {
	AuthorIdentity,
	ParsedRepo,
	RemoteFile,
	RemoteFileChange,
	RepoProvider
} from '../../src/lib/adapters/providers/types.ts';

interface RemoteAdapterOptions {
	readonly url: string;
	readonly branch: string;
	readonly pat: string;
	readonly readOnly?: boolean;
}

interface WorkspaceSnapshot {
	readonly sha: string;
	readonly files: ReadonlyMap<string, RemoteFile>;
}

const SUBTREE = '.quill.md';

function quillPath(path: string, allowRoot = false): string {
	assertNoControlChars(path);
	if (allowRoot && path === '.') return path;
	const parts = path.split('/');
	if (
		parts[0] !== SUBTREE ||
		(!allowRoot && parts.length < 2) ||
		parts.some((part) => !part || part === '.' || part === '..' || /[\\:]/.test(part))
	) {
		throw new AdapterValidationError('Remote paths must be inside .quill.md.');
	}
	return path;
}

function validateBranch(branch: string): void {
	if (
		!branch ||
		branch.startsWith('-') ||
		branch === '@' ||
		branch.endsWith('.') ||
		branch.includes('..') ||
		branch.includes('@{') ||
		/[\s~^:?*[\\]/.test(branch) ||
		branch.split('/').some((part) => !part || part.startsWith('.') || part.endsWith('.lock'))
	) {
		throw new AdapterValidationError('Invalid Quill edit branch.');
	}
	assertNoControlChars(branch);
}

export class RemoteAdapter implements WritableDirectoryAdapter {
	readonly root: string;
	readonly branch: string;
	readonly readOnly: boolean;
	readonly #provider: RepoProvider;
	readonly #repo: ParsedRepo;
	readonly #pat: string;
	#cached: WorkspaceSnapshot | undefined;
	#active: Map<string, string> | undefined;
	#author: AuthorIdentity | undefined;
	#transactions = Promise.resolve();

	private constructor(provider: RepoProvider, repo: ParsedRepo, options: RemoteAdapterOptions) {
		this.root = repo.canonicalUrl;
		this.branch = options.branch;
		this.readOnly = options.readOnly ?? false;
		this.#provider = provider;
		this.#repo = repo;
		this.#pat = options.pat;
	}

	static async open(options: RemoteAdapterOptions): Promise<RemoteAdapter> {
		let url: URL;
		try {
			url = new URL(options.url);
		} catch {
			throw new AdapterValidationError('A valid GitHub or GitLab repository URL is required.');
		}
		if (
			url.protocol !== 'https:' ||
			!['github.com', 'gitlab.com'].includes(url.hostname) ||
			url.username ||
			url.password ||
			url.port ||
			url.search ||
			url.hash
		) {
			throw new AdapterValidationError(
				'A plain HTTPS github.com or gitlab.com repository URL is required.'
			);
		}
		const parts = url.pathname.split('/').filter(Boolean);
		if (
			parts.length < 2 ||
			(url.hostname === 'github.com' && parts.length !== 2) ||
			parts.some((part) => !/^[\w.-]+$/.test(part) || part === '-') ||
			parts.at(-1) === '.git'
		) {
			throw new AdapterValidationError(
				'Specify the repository URL without a branch or file suffix.'
			);
		}
		validateBranch(options.branch);
		const provider = detectProvider(url);
		if (!provider) {
			throw new AdapterValidationError('Unsupported remote Quill repository provider.');
		}
		if (!options.pat.trim()) throw new AdapterValidationError('QUILL_REMOTE_PAT is required.');
		return new RemoteAdapter(provider, provider.parseUrl(url), options);
	}

	async assertProjectDir(projectDir?: string): Promise<void> {
		if (projectDir !== undefined) {
			throw new AdapterValidationError('projectDir is only available for a local workspace.');
		}
	}

	transaction<T>(operation: () => Promise<T>): Promise<T> {
		const task = this.#transactions.then(() => this.#transact(operation));
		this.#transactions = task.then(
			() => {},
			() => {}
		);
		return task;
	}

	async #load(): Promise<WorkspaceSnapshot> {
		const tip = await this.#provider.getBranch(this.#repo, this.branch, this.#pat);
		if (!tip) throw new RemoteBranchMissingError(this.branch);
		if (tip.sha === this.#cached?.sha) return this.#cached;
		const files = await this.#provider.fetchAll(this.#repo, tip, this.#pat);
		const byPath = new Map<string, RemoteFile>();
		for (const file of files) byPath.set(quillPath(file.path), file);
		this.#cached = { sha: tip.sha, files: byPath };
		return this.#cached;
	}

	async #transact<T>(operation: () => Promise<T>): Promise<T> {
		const original = await this.#load();
		const files = new Map<string, string>();
		for (const [path, entry] of original.files) files.set(path, entry.content);
		this.#active = files;
		try {
			const result = await operation();
			const changes: RemoteFileChange[] = [];
			for (const [path, content] of files) {
				if (original.files.get(path)?.content !== content)
					changes.push({ action: 'upsert', path, content });
			}
			for (const [path, entry] of original.files) {
				if (!files.has(path)) changes.push({ action: 'delete', path, previousSha: entry.sha });
			}
			if (changes.length > 0) {
				await this.#commit(original.sha, changes);
			}
			return result;
		} finally {
			this.#active = undefined;
		}
	}

	async #commit(parentSha: string, changes: readonly RemoteFileChange[]): Promise<void> {
		this.#cached = undefined;
		if (!this.#author) {
			const user = await this.#provider.verifyAuth(this.#repo, this.#pat);
			this.#author = {
				name: user.name ?? user.login,
				email: user.email ?? 'noreply@quill.md'
			};
		}
		await this.#provider.commitBatch({
			parsed: this.#repo,
			branch: this.branch,
			pat: this.#pat,
			author: this.#author,
			parentSha,
			changes,
			message: 'Update Quill workspace through MCP',
			requireExistingBranch: true
		});
	}

	#files(): Map<string, string> {
		if (!this.#active) throw new Error('Remote filesystem calls require a workspace transaction.');
		return this.#active;
	}

	#writableFiles(): Map<string, string> {
		if (this.readOnly) throw new AdapterValidationError('The remote workspace is read-only.');
		return this.#files();
	}

	async readTextFile(path: string): Promise<string> {
		const contents = this.#files().get(quillPath(path));
		if (contents === undefined) throw new AdapterNotFoundError(path);
		return contents;
	}

	async listDirectory(path: string, options?: { recursive?: boolean }): Promise<DirectoryEntry[]> {
		const dir = quillPath(path, true);
		const prefix = dir === '.' ? '' : `${dir}/`;
		const entries = new Map<string, DirectoryEntry>();
		for (const file of this.#files().keys()) {
			if (!file.startsWith(prefix)) continue;
			const parts = file.slice(prefix.length).split('/');
			for (let index = 0; index < parts.length; index++) {
				const entryPath = parts.slice(0, index + 1).join('/');
				entries.set(entryPath, {
					name: parts[index],
					kind: index === parts.length - 1 ? 'file' : 'directory',
					path: entryPath
				});
				if (!options?.recursive) break;
			}
		}
		return [...entries.values()];
	}

	#validateFileDestination(files: ReadonlyMap<string, string>, path: string): void {
		let parent = path.slice(0, path.lastIndexOf('/'));
		while (parent) {
			if (files.has(parent)) throw new AdapterValidationError(`Parent is a file: ${parent}`);
			parent = parent.slice(0, Math.max(0, parent.lastIndexOf('/')));
		}
		for (const file of files.keys()) {
			if (file.startsWith(`${path}/`))
				throw new AdapterValidationError(`Destination is a directory: ${path}`);
		}
	}

	async writeTextFile(path: string, contents: string): Promise<void> {
		const files = this.#writableFiles();
		const target = quillPath(path);
		this.#validateFileDestination(files, target);
		files.set(target, contents);
	}

	async createTextFile(path: string, contents: string): Promise<void> {
		const files = this.#writableFiles();
		const target = quillPath(path);
		if (files.has(target)) {
			throw Object.assign(new Error(`File already exists: ${path}`), { code: 'EEXIST' });
		}
		this.#validateFileDestination(files, target);
		files.set(target, contents);
	}

	async removeFile(path: string): Promise<void> {
		if (!this.#writableFiles().delete(quillPath(path))) throw new AdapterNotFoundError(path);
	}

	async moveFile(from: string, to: string): Promise<void> {
		const files = this.#writableFiles();
		const source = quillPath(from);
		const target = quillPath(to);
		if (source === target) return;
		const contents = files.get(source);
		if (contents === undefined) throw new AdapterNotFoundError(from);
		await this.createTextFile(target, contents);
		files.delete(source);
	}
}
