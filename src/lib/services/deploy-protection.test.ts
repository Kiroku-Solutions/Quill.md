import { describe, expect, it, vi } from 'vitest';
import {
	applyDeployProtection,
	buildCloudflareSkipScript,
	buildIgnoreFile,
	buildVercelConfig,
	CLOUDFLARE_IGNORE_PATH,
	CLOUDFLARE_SKIP_SCRIPT_PATH,
	getVercelIgnoreCommand,
	VERCEL_CONFIG_PATH,
	VERCEL_IGNORE_PATH
} from './deploy-protection.ts';
import type { WritableDirectoryAdapter } from '../adapters/directory-adapter.ts';
import type { CommitQueueStore } from '../state/commit-queue.svelte.ts';

function createMemoryAdapter(initial: Record<string, string> = {}): {
	adapter: WritableDirectoryAdapter;
	files: Map<string, string>;
} {
	const files = new Map<string, string>(Object.entries(initial));
	const adapter: WritableDirectoryAdapter = {
		readTextFile: async (path) => {
			const val = files.get(path);
			if (val === undefined) throw new Error(`ENOENT: ${path}`);
			return val;
		},
		listDirectory: async () => [],
		writeTextFile: async (path, content) => {
			files.set(path, content);
		},
		removeFile: async (path) => {
			files.delete(path);
		},
		moveFile: async (from, to) => {
			const val = files.get(from);
			if (val !== undefined) {
				files.set(to, val);
				files.delete(from);
			}
		}
	};
	return { adapter, files };
}

describe('deploy-protection service', () => {
	it('builds fresh vercel.json disabling deployments for the target branch', () => {
		const raw = buildVercelConfig('quill-md');
		const parsed = JSON.parse(raw);
		expect(parsed.$schema).toBe('https://openapi.vercel.sh/vercel.json');
		expect(parsed.git.deploymentEnabled).toEqual({ 'quill-md': false });
	});

	it('merges into an existing vercel.json without losing existing keys', () => {
		const existing = JSON.stringify({
			framework: 'sveltekit',
			git: { deploymentEnabled: { staging: false } }
		});
		const parsed = JSON.parse(buildVercelConfig('docs-quill', existing));
		expect(parsed.framework).toBe('sveltekit');
		expect(parsed.git.deploymentEnabled).toEqual({
			staging: false,
			'docs-quill': false
		});
	});

	it('preserves global git.deploymentEnabled=false in existing vercel.json', () => {
		const existing = JSON.stringify({ git: { deploymentEnabled: false } });
		const parsed = JSON.parse(buildVercelConfig('quill-md', existing));
		expect(parsed.git.deploymentEnabled).toBe(false);
	});

	it('builds ignore files idempotently without duplicating .quill.md/', () => {
		const fresh = buildIgnoreFile();
		expect(fresh).toContain('.quill.md/');

		const again = buildIgnoreFile(fresh);
		expect(again).toBe(fresh);

		const merged = buildIgnoreFile('node_modules/\n');
		expect(merged).toContain('node_modules/');
		expect(merged).toContain('.quill.md/');
	});

	it('builds Cloudflare skip script checking CF_PAGES_BRANCH and WORKERS_CI_BRANCH', () => {
		const script = buildCloudflareSkipScript('quill-md');
		expect(script).toContain('CF_PAGES_BRANCH');
		expect(script).toContain('WORKERS_CI_BRANCH');
		expect(script).toContain('"quill-md"');
		expect(script).toContain('exit 0');
	});

	it('returns the Vercel ignored build step command for a custom branch', () => {
		expect(getVercelIgnoreCommand('my-issues')).toBe(
			'[ "$VERCEL_GIT_COMMIT_REF" = "my-issues" ] && exit 0 || exit 1'
		);
	});

	it('applies Vercel protection files and flushes active commitQueue with [skip ci]', async () => {
		const { adapter, files } = createMemoryAdapter();
		const flushNow = vi.fn(async () => {});
		const queue = { active: true, flushNow } as unknown as CommitQueueStore;

		const result = await applyDeployProtection(adapter, 'vercel', 'quill-md', queue);

		expect(result.files).toEqual([VERCEL_CONFIG_PATH, VERCEL_IGNORE_PATH]);
		expect(result.flushed).toBe(true);
		expect(files.has(VERCEL_CONFIG_PATH)).toBe(true);
		expect(files.has(VERCEL_IGNORE_PATH)).toBe(true);
		expect(flushNow).toHaveBeenCalledWith(expect.stringContaining('[skip ci]'));
	});

	it('applies Cloudflare protection files locally without flushing when queue is inactive', async () => {
		const { adapter, files } = createMemoryAdapter();
		const result = await applyDeployProtection(adapter, 'cloudflare', 'quill-md', null);

		expect(result.files).toEqual([CLOUDFLARE_IGNORE_PATH, CLOUDFLARE_SKIP_SCRIPT_PATH]);
		expect(result.flushed).toBe(false);
		expect(files.has(CLOUDFLARE_IGNORE_PATH)).toBe(true);
		expect(files.has(CLOUDFLARE_SKIP_SCRIPT_PATH)).toBe(true);
	});
});
