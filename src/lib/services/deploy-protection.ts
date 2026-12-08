/**
 * Deploy-protection configuration generator for Vercel and Cloudflare.
 *
 * When Quill.md initializes or commits to its dedicated edit branch
 * (default `quill-md`), Git-connected deployment platforms like Vercel or
 * Cloudflare Pages / Workers Builds may trigger unnecessary preview builds.
 *
 * This service generates (or safely merges into existing) configuration files
 * that prevent those builds from running on the Quill.md branch and exclude
 * `.quill.md/` from upload/watch paths.
 */

import type { WritableDirectoryAdapter } from '../adapters/directory-adapter.ts';
import { DEFAULT_EDIT_BRANCH } from '../adapters/remote.ts';
import type { CommitQueueStore } from '../state/commit-queue.svelte.ts';

export type DeployProvider = 'vercel' | 'cloudflare';

export interface DeployProtectionResult {
	readonly provider: DeployProvider;
	readonly branch: string;
	readonly files: readonly string[];
	readonly flushed: boolean;
}

export const VERCEL_CONFIG_PATH = 'vercel.json';
export const VERCEL_IGNORE_PATH = '.vercelignore';
export const CLOUDFLARE_IGNORE_PATH = '.cfignore';
export const CLOUDFLARE_SKIP_SCRIPT_PATH = 'scripts/skip-quill-build.sh';

/** Normalize branch name, falling back to `quill-md` if empty. */
export function resolveTargetBranch(branch?: string | null): string {
	const trimmed = branch?.trim();
	return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_EDIT_BRANCH;
}

/**
 * Return the Vercel Dashboard "Ignored Build Step" command that skips builds
 * whenever the checked-out Git ref matches `branch`.
 */
export function getVercelIgnoreCommand(branch?: string | null): string {
	const target = resolveTargetBranch(branch);
	return `[ "$VERCEL_GIT_COMMIT_REF" = "${target}" ] && exit 0 || exit 1`;
}

/**
 * Return the Cloudflare Pages / Workers Builds command prefix using the
 * generated skip script.
 */
export function getCloudflareBuildCommand(): string {
	return `sh ${CLOUDFLARE_SKIP_SCRIPT_PATH}`;
}

/**
 * Build or merge a `vercel.json` file that disables automatic Git deployments
 * on `branch` via `git.deploymentEnabled`.
 *
 * Existing properties are preserved. If `git.deploymentEnabled` is already
 * `false` (all Git deployments disabled globally), it is left untouched.
 */
export function buildVercelConfig(branch?: string | null, existingContent?: string | null): string {
	const target = resolveTargetBranch(branch);
	let parsed: Record<string, unknown> = {};

	if (existingContent && existingContent.trim().length > 0) {
		try {
			const raw = JSON.parse(existingContent);
			if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
				parsed = { ...(raw as Record<string, unknown>) };
			}
		} catch {
			// Fall back to a fresh config if the existing file is malformed JSON.
			parsed = {};
		}
	}

	if (!('$schema' in parsed)) {
		parsed = {
			$schema: 'https://openapi.vercel.sh/vercel.json',
			...parsed
		};
	}

	const existingGit =
		parsed.git && typeof parsed.git === 'object' && !Array.isArray(parsed.git)
			? { ...(parsed.git as Record<string, unknown>) }
			: {};

	const existingEnabled = existingGit.deploymentEnabled;
	if (existingEnabled === false) {
		// All automatic Git deployments are already disabled globally.
		parsed.git = existingGit;
	} else {
		const map: Record<string, boolean> =
			existingEnabled && typeof existingEnabled === 'object' && !Array.isArray(existingEnabled)
				? { ...(existingEnabled as Record<string, boolean>) }
				: {};
		map[target] = false;
		existingGit.deploymentEnabled = map;
		parsed.git = existingGit;
	}

	return `${JSON.stringify(parsed, null, 2)}\n`;
}

/**
 * Build or update an ignore file (`.vercelignore` or `.cfignore`) to exclude
 * `.quill.md/` idempotently without duplicating existing rules.
 */
export function buildIgnoreFile(existingContent?: string | null): string {
	const base = existingContent ?? '';
	const lines = base.split(/\r?\n/).map((line) => line.trim());
	const alreadyIgnored = lines.some(
		(line) => line === '.quill.md' || line === '.quill.md/' || line === '/.quill.md/'
	);
	if (alreadyIgnored) {
		return base.endsWith('\n') ? base : `${base}\n`;
	}

	const trimmedEnd = base.replace(/\s+$/, '');
	const block = '# Quill.md documentation\n.quill.md/\n';
	return trimmedEnd.length > 0 ? `${trimmedEnd}\n\n${block}` : block;
}

/**
 * Build a POSIX shell script that exits cleanly (0) when Cloudflare Pages or
 * Workers Builds runs on the Quill.md branch.
 */
export function buildCloudflareSkipScript(branch?: string | null): string {
	const target = resolveTargetBranch(branch);
	return [
		'#!/bin/sh',
		`# Skip Cloudflare Pages / Workers Builds on the Quill.md branch (${target}).`,
		'BRANCH="${CF_PAGES_BRANCH:-${WORKERS_CI_BRANCH:-}}"',
		`if [ "$BRANCH" = "${target}" ]; then`,
		'  echo "Skipping Cloudflare build for Quill.md branch ($BRANCH)."',
		'  exit 0',
		'fi',
		''
	].join('\n');
}

async function readExistingOrNull(
	adapter: WritableDirectoryAdapter,
	path: string
): Promise<string | null> {
	try {
		return await adapter.readTextFile(path);
	} catch {
		return null;
	}
}

/**
 * Generate and write deploy-protection files for the chosen provider into the
 * active repository adapter (Local or Remote). When a remote `commitQueue` is
 * active, flushes immediately with `[skip ci]` in the commit message.
 */
export async function applyDeployProtection(
	adapter: WritableDirectoryAdapter,
	provider: DeployProvider,
	branch?: string | null,
	commitQueue?: CommitQueueStore | null
): Promise<DeployProtectionResult> {
	const target = resolveTargetBranch(branch);
	const written: string[] = [];

	if (provider === 'vercel') {
		const existingVercel = await readExistingOrNull(adapter, VERCEL_CONFIG_PATH);
		const existingIgnore = await readExistingOrNull(adapter, VERCEL_IGNORE_PATH);

		await adapter.writeTextFile(VERCEL_CONFIG_PATH, buildVercelConfig(target, existingVercel));
		written.push(VERCEL_CONFIG_PATH);

		await adapter.writeTextFile(VERCEL_IGNORE_PATH, buildIgnoreFile(existingIgnore));
		written.push(VERCEL_IGNORE_PATH);
	} else {
		const existingIgnore = await readExistingOrNull(adapter, CLOUDFLARE_IGNORE_PATH);

		await adapter.writeTextFile(CLOUDFLARE_IGNORE_PATH, buildIgnoreFile(existingIgnore));
		written.push(CLOUDFLARE_IGNORE_PATH);

		await adapter.writeTextFile(CLOUDFLARE_SKIP_SCRIPT_PATH, buildCloudflareSkipScript(target));
		written.push(CLOUDFLARE_SKIP_SCRIPT_PATH);
	}

	let flushed = false;
	if (commitQueue?.active) {
		await commitQueue.flushNow(
			`chore(quill.md): configure ${provider} deploy protection for ${target} [skip ci]`
		);
		flushed = true;
	}

	return {
		provider,
		branch: target,
		files: written,
		flushed
	};
}
