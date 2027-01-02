import { randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import * as fs from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import {
	assertNoControlChars,
	type DirectoryEntry,
	type WritableDirectoryAdapter
} from '../../src/lib/adapters/directory-adapter.ts';
import { AdapterNotFoundError, AdapterValidationError } from '../../src/lib/adapters/errors.ts';

const WORKSPACE_DIRECTORY = '.quill.md';
const TEMP_PREFIX = '.quill-tmp-';
const WINDOWS_DEVICE = /^(?:con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i;

function hasCode(error: unknown, code: string): boolean {
	return (error as NodeJS.ErrnoException | null)?.code === code;
}

function workspaceSegments(path: string): string[] {
	assertNoControlChars(path);
	const segments = path.split('/');
	if (
		segments[0] !== WORKSPACE_DIRECTORY ||
		segments.some(
			(segment) =>
				!segment ||
				/[\\:*?"<>|]/.test(segment) ||
				/[. ]$/.test(segment) ||
				segment.startsWith(TEMP_PREFIX) ||
				(process.platform === 'win32' && WINDOWS_DEVICE.test(segment))
		)
	) {
		throw new AdapterValidationError('Expected a relative path inside .quill.md.', { path });
	}
	return segments;
}

/** Local disk access for the explicitly configured Quill workspace. */
export class LocalAdapter implements WritableDirectoryAdapter {
	readonly root: string;
	private readonly rootStats: Stats;

	private constructor(root: string, rootStats: Stats) {
		this.root = root;
		this.rootStats = rootStats;
	}

	static async open(root: string): Promise<LocalAdapter> {
		const canonical = await fs.realpath(root);
		const stats = await fs.stat(canonical);
		if (!stats.isDirectory()) {
			throw new AdapterValidationError('The configured project root must be a directory.');
		}
		return new LocalAdapter(canonical, stats);
	}

	async assertProjectDir(projectDir?: string): Promise<void> {
		if (projectDir === undefined) return;
		const candidate = isAbsolute(projectDir)
			? await fs.realpath(projectDir).catch(() => null)
			: null;
		if (candidate === null || relative(this.root, candidate) !== '') {
			throw new AdapterValidationError('projectDir must match the configured project root.');
		}
	}

	private async assertRoot(): Promise<void> {
		const current = await fs.lstat(this.root);
		if (
			!current.isDirectory() ||
			current.dev !== this.rootStats.dev ||
			current.ino !== this.rootStats.ino ||
			relative(this.root, await fs.realpath(this.root)) !== ''
		) {
			throw new AdapterValidationError('The configured project root has changed.');
		}
	}

	private async resolvePath(
		path: string,
		kind: DirectoryEntry['kind'],
		createParents = false
	): Promise<string> {
		const segments = workspaceSegments(path);
		if (kind === 'file' && segments.length === 1) {
			throw new AdapterValidationError('Expected a file path inside .quill.md.', { path });
		}
		await this.assertRoot();
		let current = this.root;
		try {
			for (const [index, segment] of segments.entries()) {
				current = join(current, segment);
				const leaf = index === segments.length - 1;
				const directory = !leaf || kind === 'directory';
				const stats = await fs.lstat(current).catch(async (error: unknown) => {
					if (!hasCode(error, 'ENOENT') || !createParents) throw error;
					if (!directory) return null;
					await fs.mkdir(current).catch((mkdirError: unknown) => {
						if (!hasCode(mkdirError, 'EEXIST')) throw mkdirError;
					});
					return fs.lstat(current);
				});
				if (stats && !(directory ? stats.isDirectory() : stats.isFile())) {
					throw new AdapterValidationError(
						'Expected a regular file or directory. Symbolic links are not supported.',
						{ path }
					);
				}
			}
		} catch (error: unknown) {
			if (hasCode(error, 'ENOENT')) throw new AdapterNotFoundError(path, error);
			throw error;
		}
		return current;
	}

	async readTextFile(path: string): Promise<string> {
		const target = await this.resolvePath(path, 'file');
		try {
			const file = await fs.open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
			try {
				return await file.readFile('utf8');
			} finally {
				await file.close();
			}
		} catch (error: unknown) {
			if (hasCode(error, 'ENOENT')) throw new AdapterNotFoundError(path, error);
			throw error;
		}
	}

	async listDirectory(path: string, options?: { recursive?: boolean }): Promise<DirectoryEntry[]> {
		try {
			const target = await this.resolvePath(path, 'directory');
			const entries: DirectoryEntry[] = [];
			const children = await fs.readdir(target, { withFileTypes: true });
			for (const child of children) {
				if (child.name.startsWith(TEMP_PREFIX)) continue;
				if (!child.isDirectory() && !child.isFile()) continue;
				const kind = child.isDirectory() ? 'directory' : 'file';
				entries.push({ name: child.name, kind, path: child.name });
				if (options?.recursive && kind === 'directory') {
					for (const entry of await this.listDirectory(`${path}/${child.name}`, options)) {
						entries.push({ ...entry, path: `${child.name}/${entry.path ?? entry.name}` });
					}
				}
			}
			return entries;
		} catch (error: unknown) {
			if (error instanceof AdapterNotFoundError || hasCode(error, 'ENOENT')) return [];
			throw error;
		}
	}

	async writeTextFile(path: string, contents: string): Promise<void> {
		await this.installTextFile(path, contents, false);
	}

	async createTextFile(path: string, contents: string): Promise<void> {
		await this.installTextFile(path, contents, true);
	}

	private async installTextFile(path: string, contents: string, exclusive: boolean): Promise<void> {
		const target = await this.resolvePath(path, 'file', true);
		const temp = join(dirname(target), `${TEMP_PREFIX}${randomUUID()}`);
		const file = await fs.open(temp, 'wx');
		try {
			try {
				await file.writeFile(contents, 'utf8');
				await file.sync();
			} finally {
				await file.close();
			}
			await this.resolvePath(path, 'file', true);
			if (exclusive) await fs.link(temp, target);
			else await fs.rename(temp, target);
		} finally {
			await fs.rm(temp, { force: true }).catch(() => {});
		}
	}

	async removeFile(path: string): Promise<void> {
		const target = await this.resolvePath(path, 'file');
		try {
			await fs.unlink(target);
		} catch (error: unknown) {
			if (hasCode(error, 'ENOENT')) throw new AdapterNotFoundError(path, error);
			throw error;
		}
	}

	async moveFile(from: string, to: string): Promise<void> {
		const source = await this.resolvePath(from, 'file');
		const target = await this.resolvePath(to, 'file', true);
		if (relative(source, target) === '') return;
		await fs.link(source, target);
		try {
			await this.removeFile(from);
		} catch (error: unknown) {
			try {
				await this.removeFile(to);
			} catch (rollbackError: unknown) {
				throw new AggregateError(
					[error, rollbackError],
					'Could not move file or remove its copy.',
					{ cause: rollbackError }
				);
			}
			throw error;
		}
	}
}
