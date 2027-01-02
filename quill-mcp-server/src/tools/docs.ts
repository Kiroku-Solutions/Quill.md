import { parseDocumentFile, serializeDocument } from '../../../src/lib/services/document-saver.ts';
import { WorkspaceError, revisionOf, type WorkspaceContext } from '../workspace.ts';
import { isMissing } from './init.ts';

export type DocumentKind = 'wiki' | 'adr';

function checkPath(path: string): string {
	if (
		!path.endsWith('.md') ||
		path.split('/').some((segment) => !segment || segment === '.' || segment === '..') ||
		/[\\:]/.test(path)
	) {
		throw new WorkspaceError(
			'INVALID_INPUT',
			'Use a relative Markdown path inside the document collection.'
		);
	}
	return path;
}

export async function listDocuments(
	workspace: WorkspaceContext,
	kind: DocumentKind,
	offset: number,
	limit: number
) {
	const directory = `.quill.md/${kind}`;
	let paths: string[];
	try {
		const entries = await workspace.adapter.listDirectory(directory, { recursive: true });
		paths = entries
			.filter((entry) => entry.kind === 'file' && entry.name.endsWith('.md'))
			.map((entry) => entry.path ?? entry.name)
			.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
	} catch (error) {
		if (isMissing(error)) return { kind, paths: [], total: 0, nextOffset: null };
		throw error;
	}
	return {
		kind,
		paths: paths.slice(offset, offset + limit),
		total: paths.length,
		nextOffset: offset + limit < paths.length ? offset + limit : null
	};
}

export async function readDocument(workspace: WorkspaceContext, kind: DocumentKind, path: string) {
	const text = await workspace.adapter.readTextFile(`.quill.md/${kind}/${checkPath(path)}`);
	const parsed = await parseDocumentFile(text);
	return {
		kind,
		path,
		id: typeof parsed.data.id === 'string' && parsed.data.id ? parsed.id : null,
		content: parsed.content,
		immutable: parsed.immutable,
		integrityWarning: parsed.integrityWarning,
		revision: await revisionOf(text)
	};
}

export async function createDocument(
	workspace: WorkspaceContext,
	kind: DocumentKind,
	title: string,
	content: string
) {
	const segments = title.trim().split('/');
	// Preserve the existing naming convention for nested titles.
	if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
		throw new WorkspaceError(
			'INVALID_INPUT',
			'Provide a title with non-empty relative path segments.'
		);
	}
	const path = checkPath(
		`${segments.map((segment) => segment.replace(/[^\p{L}\p{N}_-]/gu, '_')).join('/')}.md`
	);
	const id = crypto.randomUUID();
	const text = await serializeDocument(id, false, content);
	await workspace.createTextFile(`.quill.md/${kind}/${path}`, text);
	return { kind, id, path, revision: await revisionOf(text) };
}

export async function updateDocument(
	workspace: WorkspaceContext,
	kind: DocumentKind,
	path: string,
	expectedRevision: string,
	content: string
) {
	const filepath = `.quill.md/${kind}/${checkPath(path)}`;
	const text = await workspace.adapter.readTextFile(filepath);
	const parsed = await parseDocumentFile(text);
	if (parsed.immutable) {
		throw new WorkspaceError('IMMUTABLE', 'The document is immutable and cannot be edited.', {
			path
		});
	}
	const data = { ...parsed.data };
	delete data.id;
	delete data.immutable;
	delete data.integrity_hash;
	const id = parsed.id || crypto.randomUUID();
	const serialized = await serializeDocument(id, false, content, data);
	if ((await revisionOf(await workspace.adapter.readTextFile(filepath))) !== expectedRevision) {
		throw new WorkspaceError(
			'REVISION_CONFLICT',
			'The document revision changed. Read it again before updating.',
			{ path }
		);
	}
	await workspace.adapter.writeTextFile(filepath, serialized);
	return { kind, path, id, revision: await revisionOf(serialized) };
}
