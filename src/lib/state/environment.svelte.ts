/**
 * Environment store — tracks the active `.quill.md/envs/<path>` selection
 * and resolves the active issues directory reactively from `ConfigStore`.
 *
 * Zero-overhead guarantee: when `config.environments` is absent, disabled,
 * or empty, `enabled` is `false`, `activeEnvId` / `activeEnv` are `null`,
 * and `activeIssuesDir` resolves to the canonical `.quill.md/issues`.
 */

import type { EnvironmentDef } from '../types/index.ts';
import { resolveEnvIssuesDir } from '../services/environments.ts';
import type { ConfigStore } from './config.svelte.ts';

const ACTIVE_ENV_STORAGE_KEY = 'quill.md.activeEnv';

export interface EnvironmentStore {
	readonly enabled: boolean;
	readonly environments: readonly EnvironmentDef[];
	readonly activeEnvId: string | null;
	readonly activeEnv: EnvironmentDef | null;
	readonly activeIssuesDir: string;
	readonly setActiveEnv: (envId: string, options?: { openIssueId?: string }) => void;
	readonly consumePendingIssueId: () => string | null;
}

function readStoredEnvId(): string | null {
	if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
		return null;
	}
	try {
		const raw = window.localStorage.getItem(ACTIVE_ENV_STORAGE_KEY);
		return raw && raw.length > 0 ? raw : null;
	} catch {
		return null;
	}
}

function writeStoredEnvId(envId: string): void {
	if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
		return;
	}
	try {
		window.localStorage.setItem(ACTIVE_ENV_STORAGE_KEY, envId);
	} catch {
		// Ignore storage quota / private mode failures.
	}
}

/**
 * Create a reactive Svelte 5 environment store backed by `configStore`.
 */
export function createEnvironmentStore(configStore: ConfigStore): EnvironmentStore {
	let selectedEnvId = $state<string | null>(readStoredEnvId());

	const enabled = $derived(
		Boolean(
			configStore.config?.environments?.enabled && configStore.config.environments.items.length > 0
		)
	);

	const environments = $derived<readonly EnvironmentDef[]>(
		enabled ? (configStore.config?.environments?.items ?? []) : []
	);

	const activeEnv = $derived.by<EnvironmentDef | null>(() => {
		if (!enabled) return null;
		const envsConfig = configStore.config?.environments;
		if (!envsConfig || envsConfig.items.length === 0) return null;

		if (selectedEnvId) {
			const match = envsConfig.items.find((item) => item.id === selectedEnvId);
			if (match) return match;
		}
		const defaultMatch = envsConfig.items.find((item) => item.id === envsConfig.default_env);
		return defaultMatch ?? envsConfig.items[0] ?? null;
	});

	const activeEnvId = $derived<string | null>(activeEnv?.id ?? null);

	const activeIssuesDir = $derived<string>(resolveEnvIssuesDir(activeEnvId, configStore.config));

	let pendingIssueId: string | null = null;

	function setActiveEnv(envId: string, options?: { openIssueId?: string }): void {
		pendingIssueId = options?.openIssueId ?? null;
		selectedEnvId = envId;
		writeStoredEnvId(envId);
	}

	function consumePendingIssueId(): string | null {
		const id = pendingIssueId;
		pendingIssueId = null;
		return id;
	}

	return {
		get enabled() {
			return enabled;
		},
		get environments() {
			return environments;
		},
		get activeEnvId() {
			return activeEnvId;
		},
		get activeEnv() {
			return activeEnv;
		},
		get activeIssuesDir() {
			return activeIssuesDir;
		},
		setActiveEnv,
		consumePendingIssueId
	};
}
