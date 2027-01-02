import { z } from 'zod';
import type { WritableDirectoryAdapter } from '../../src/lib/adapters/directory-adapter.ts';
import {
	AdapterNotFoundError,
	AdapterValidationError,
	RemoteConflictError,
	RemoteBranchMissingError,
	RemoteAuthError
} from '../../src/lib/adapters/errors.ts';
import { computeIntegrityHash } from '../../src/lib/services/integrity.ts';

export interface WorkspaceContext {
	root: string;
	branch?: string;
	readOnly?: boolean;
	adapter: WritableDirectoryAdapter;
	checkProjectDir(projectDir?: string): Promise<void>;
	run<T>(operation: () => Promise<T>): Promise<T>;
	createTextFile(path: string, contents: string): Promise<void>;
}

export interface WorkspaceAdapter extends WritableDirectoryAdapter {
	root: string;
	branch?: string;
	readOnly?: boolean;
	assertProjectDir(projectDir?: string): Promise<void>;
	createTextFile(path: string, contents: string): Promise<void>;
	transaction?<T>(operation: () => Promise<T>): Promise<T>;
}

export function createWorkspace(adapter: WorkspaceAdapter): WorkspaceContext {
	let pending: Promise<unknown> = Promise.resolve();
	return {
		root: adapter.root,
		branch: adapter.branch,
		readOnly: adapter.readOnly,
		adapter,
		checkProjectDir: (projectDir) => adapter.assertProjectDir(projectDir),
		createTextFile: (path, contents) => adapter.createTextFile(path, contents),
		run<T>(operation: () => Promise<T>): Promise<T> {
			const result = pending.then(() =>
				adapter.transaction ? adapter.transaction(operation) : operation()
			);
			pending = result.catch(() => undefined);
			return result;
		}
	};
}

export const projectDirSchema = z
	.string()
	.optional()
	.describe('Optional path matching the bound local workspace.');
export const revisionOf = computeIntegrityHash;

export class WorkspaceError extends Error {
	constructor(
		readonly code: string,
		message: string,
		readonly details?: unknown
	) {
		super(message);
	}
}

export function textResult(data: Record<string, unknown>) {
	return {
		content: [{ type: 'text' as const, text: JSON.stringify(data) }],
		structuredContent: data
	};
}

export function toolError(error: unknown) {
	let code = 'OPERATION_FAILED';
	if (error instanceof WorkspaceError) code = error.code;
	if (error instanceof AdapterNotFoundError) code = 'NOT_FOUND';
	if (error instanceof AdapterValidationError) code = 'INVALID_INPUT';
	if (error instanceof RemoteConflictError) code = 'REVISION_CONFLICT';
	if (error instanceof RemoteBranchMissingError) code = 'BRANCH_NOT_FOUND';
	if (error instanceof RemoteAuthError) code = 'AUTH_FAILED';
	if (error && typeof error === 'object' && 'code' in error) {
		if (error.code === 'EEXIST') code = 'ALREADY_EXISTS';
		if (error.code === 'ENOENT') code = 'NOT_FOUND';
	}
	const message = error instanceof Error ? error.message : 'Unexpected workspace error';
	const details = error instanceof WorkspaceError ? error.details : undefined;
	return {
		content: [
			{
				type: 'text' as const,
				text: JSON.stringify({ code, message, ...(details === undefined ? {} : { details }) })
			}
		],
		isError: true
	};
}

export async function callWorkspace(
	workspace: WorkspaceContext,
	projectDir: string | undefined,
	operation: () => Promise<Record<string, unknown>>
) {
	try {
		await workspace.checkProjectDir(projectDir);
		return textResult(await workspace.run(operation));
	} catch (error) {
		return toolError(error);
	}
}
