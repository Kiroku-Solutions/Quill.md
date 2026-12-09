/**
 * Editor store — owns the in-flight edit buffer for a single issue and
 * delegates persistence to the issues store.
 *
 * Reactivity: `activeId`, `isDirty` are Svelte 5 `$state` slots;
 * `draft` is `$state.raw` (a single `LoadedIssue` snapshot — the rune
 * avoids deep-proxying its nested arrays/maps; the rune proxy on a
 * draft object would interfere with the clone-based save/discard
 * contract). The public `errors` and `integrityWarning` getters
 * stay as plain passthroughs — they re-run on every read and do not
 * benefit from `$derived` memoisation.
 *
 * Behaviour:
 *  - `open(id)` deep-clones the {@link LoadedIssue} from `issues.byId` into
 *    a `draft` and resets the dirty flag. The clone is the only handle the
 *    editor mutates; the source of truth in the issues store is left
 *    untouched until `save()` succeeds.
 *  - `close()` resets everything to the empty state (`activeId = null`,
 *    `draft = null`, `isDirty = false`).
 *  - `patchField(key, value)` writes to either a system field on
 *    `draft.issue` or a custom field on `draft.issue.customFields`,
 *    depending on whether the key is in the system key set. The split
 *    matches the on-disk shape (ERS §6.1.3) — system keys live at the top
 *    level, template-defined keys go in the `customFields` map. Setting
 *    a value to `undefined` removes a custom key. Setting a system field
 *    to `undefined` is a no-op (we don't want to corrupt required keys).
 *  - `patchSection(name, markdown)` updates an existing section by name
 *    or appends a new one if the name is unknown. This matches the
 *    "templated section" model from the ERS — the editor lets the user
 *    reorder / rename via this single verb.
 *  - `save()` delegates to `issues.save(activeId)`. The actual
 *    serialize-then-write-then-reparse flow lives in the issues store;
 *    we just plumb the call.
 *  - `discard()` re-clones from the issues store and clears the dirty
 *    flag. The previous draft is dropped on the floor.
 *  - `errors` is recomputed on every read by calling
 *    `issues.validate(activeId)`. Validate is cheap (no I/O) and reads
 *    the in-memory issue, so memoising is not worth the staleness
 *    surface area.
 *  - `integrityWarning` mirrors `draft.issue.integrityWarning` — the
 *    flag is set on the source record by the parser, and our clone
 *    copies it, so this getter is just a passthrough.
 *
 * No filesystem access, no adapter dependency, no async coordination of
 * its own — `issues.save()` already handles the per-id serialisation
 * (plan §C.4 / state-of-the-art §3.2).
 *
 * Dependencies:
 *  - `issues` is required (the editor wraps it).
 *  - `config` and `templates` are accepted to match the plan's contract
 *    (`EditorStoreDeps`) and to keep the seam in place for a future
 *    enhancement that needs to read template defaults on `open()`. The
 *    current implementation does not call into them — `open` clones
 *    verbatim. They are read by `issues.save()` indirectly.
 */

import type { Issue, IssueSection, LoadedIssue, FrontmatterValue } from '../types/index.ts';
import { FIELD_TO_YAML } from '../types/index.ts';
import { validateIssue, type ValidationError } from '../services/validator.ts';
import type { ConfigStore } from './config.svelte.ts';
import type { TemplatesStore } from './templates.svelte.ts';
import type { IssuesStore } from './issues.svelte.ts';
import type { CommitQueueStore } from './commit-queue.svelte.ts';
import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import {
	createIssueYDoc,
	isYDocSeeded,
	serializeYDoc,
	createRoom,
	createCollabPresenceStore,
	type CollabPresenceStore
} from '../collab/index.ts';
import { sha256Hex } from '../services/integrity';
import { canonicalForm } from '../services/serializer.ts';
import { readPat, readSessionMeta } from './pat-storage.ts';
import { teamWsUrl } from '../adapters/team.ts';

/**
 * System frontmatter keys live on `Issue.fields`; everything else is a
 * template-defined custom field on `Issue.customFields`. Derived from
 * `FIELD_TO_YAML` so a new system field added to the type layer is
 * automatically picked up here (no hand-maintained list to drift).
 *
 * Note: `SYSTEM_FRONTMATTER_KEY_ORDER` (snake_case YAML keys) is the
 * on-disk equivalent. We use `FIELD_TO_YAML` keys here because the editor
 * operates on the in-memory `Issue` (camelCase), not on YAML directly.
 */
const SYSTEM_KEYS: ReadonlySet<string> = new Set(Object.keys(FIELD_TO_YAML));

function cloneLoaded(src: LoadedIssue): LoadedIssue {
	if (typeof structuredClone === 'function') {
		return structuredClone(src) as LoadedIssue;
	}
	return JSON.parse(JSON.stringify(src)) as LoadedIssue;
}

export interface EditorStore {
	/**
	 * The id of the issue currently loaded in the editor's draft buffer.
	 * `null` when no issue is open. Plain `string` so call sites (and the
	 * comparison `expect(activeId).toBe('1')` test pattern) work without
	 * having to brand first.
	 */
	readonly activeId: string | null;
	readonly draft: LoadedIssue | null;
	readonly ydoc: Y.Doc | null;
	readonly awareness: Awareness | null;
	readonly collabPresence: CollabPresenceStore | null;
	readonly connectionState: 'connecting' | 'connected' | 'disconnected';
	readonly remoteUnsavedEdits: boolean;
	readonly isDirty: boolean;
	readonly integrityWarning: boolean;
	readonly errors: readonly ValidationError[];

	/** Clone the given issue into the draft buffer. No-op if not found. */
	readonly open: (id: string) => Promise<void>;
	/** Clear the editor — resets `activeId`, `draft`, `isDirty`. */
	readonly close: () => void;
	/**
	 * Patch a single field. System keys (see `SYSTEM_KEYS`) write directly
	 * to `draft.issue`; any other key writes to `draft.issue.customFields`.
	 * Sets `isDirty = true`.
	 */
	readonly patchField: (key: string, value: unknown) => void;
	/**
	 * Patch a Markdown section by name. If the section exists, its
	 * `markdown` is replaced. Otherwise a new section is appended. Sets
	 * `isDirty = true`.
	 */
	readonly patchSection: (name: string, markdown: string) => void;
	/** Persist the draft to disk. Delegates to `issues.save(activeId)`. */
	readonly save: () => Promise<void>;
	/** Re-clone the source issue into the draft, clearing the dirty flag. */
	readonly discard: () => Promise<void>;
	/** Helper to retrieve the Y.Text instance for a section by name. */
	readonly getSectionYText: (name: string) => Y.Text | undefined;
}

export interface EditorStoreDeps {
	readonly activeTeam?: () => { project: string; email: string; branch: string } | null | undefined;
	readonly issues: IssuesStore;
	readonly config: ConfigStore;
	readonly templates: TemplatesStore;
	/**
	 * Optional commit queue (Remote Edit Mode only). When supplied, the
	 * editor's `save()` bypasses the queue's debounce window so each
	 * per-save click produces one commit on the edit branch with a
	 * per-file message (FR-16). Kanban drags do not pass through here
	 * — they call `issues.save()` directly, which enqueues but lets the
	 * debounce coalesce multiple drags into one commit.
	 *
	 * Omit this dep in Local Mode (or in tests that don't exercise the
	 * remote write path) — the editor will then behave exactly as
	 * before, without any flush-after-save.
	 */
	readonly commitQueue?: CommitQueueStore;
}

/**
 * Build an {@link EditorStore}.
 *
 * The store holds no module-level state and depends only on the injected
 * `issues` / `config` / `templates` stores. The factory is cheap — there
 * is no async bootstrap.
 */
export function createEditorStore(deps: EditorStoreDeps): EditorStore {
	const { issues, commitQueue } = deps;

	let activeId = $state<string | null>(null);
	let draft = $state.raw<LoadedIssue | null>(null);
	let ydoc = $state.raw<Y.Doc | null>(null);
	let awareness = $state.raw<Awareness | null>(null);
	let collabPresence = $state.raw<CollabPresenceStore | null>(null);
	let connectionState = $state<'connecting' | 'connected' | 'disconnected'>('disconnected');
	let remoteUnsavedEdits = $state<boolean>(false);
	let isDirty = $state<boolean>(false);
	let revision = $state<number>(0);
	let isSeeding = false;

	let providerCleanup: ((isDirty?: boolean) => void) | null = null;

	function syncDraft(doc: Y.Doc): void {
		if (!draft || !isYDocSeeded(doc)) return;
		const { fields, customFields, sections } = serializeYDoc(doc, draft.issue);
		draft = { ...draft, issue: { ...draft.issue, fields, customFields, sections } };
	}

	async function open(id: string): Promise<void> {
		const source = issues.byId.get(id);
		if (!source) {
			// Unknown id — close rather than open a half-state. The caller
			// likely has a stale id from a previous session.
			close();
			return;
		}
		activeId = id;
		draft = cloneLoaded(source);
		remoteUnsavedEdits = false;
		connectionState = 'disconnected';

		if (providerCleanup) {
			providerCleanup(isDirty);
			providerCleanup = null;
		}
		if (collabPresence) collabPresence.destroy();
		if (ydoc) ydoc.destroy();
		if (awareness) awareness.destroy();
		isDirty = false;

		// Create an EMPTY Y.Doc — content will come from either the server
		// (if another client already seeded it) or from the local issue.
		const doc = new Y.Doc();
		ydoc = doc;
		doc.on('update', () => {
			if (isSeeding || ydoc !== doc) return;
			syncDraft(doc);
			isDirty = true;
			revision++;
		});

		awareness = new Awareness(ydoc);
		collabPresence = createCollabPresenceStore(awareness);

		const c = deps.config.config?.collaboration;
		const session = typeof readSessionMeta === 'function' ? readSessionMeta() : null;
		const member = deps.activeTeam?.();
		const project = member?.project;
		const collabConfig = {
			enabled: project ? c?.enabled !== false : (c?.enabled ?? false),
			serverUrl: project ? teamWsUrl() : (c?.server_url ?? ''),
			teamRoom:
				project && source.sourcePath
					? 'team/' +
						project +
						'/' +
						encodeURIComponent(member.branch) +
						'/' +
						(await sha256Hex(canonicalForm(source.issue))) +
						'/' +
						source.sourcePath
					: undefined,
			displayName:
				member?.email ??
				(typeof localStorage !== 'undefined'
					? localStorage.getItem('quill.md.collabName') || 'Anonymous'
					: 'Anonymous'),
			token: project ? undefined : (readPat() ?? undefined)
		};

		if (ydoc !== doc) return;
		if (collabConfig.enabled && collabConfig.serverUrl.trim()) {
			connectionState = 'connecting';
			const repoPath = source.sourcePath ?? 'local-repo';
			const repoContext = session ? `${session.url}/${session.editBranch}` : 'local';
			const roomSeed = `quill/${repoContext}/${id}/${repoPath}`;
			try {
				const { provider, cleanup } = await createRoom(doc, roomSeed, collabConfig);
				if (ydoc !== doc) {
					cleanup();
					return;
				}
				if (provider.awareness) {
					awareness = provider.awareness;
					if (collabPresence) {
						collabPresence.destroy();
					}
					collabPresence = createCollabPresenceStore(awareness);
				}

				connectionState = provider.isSynced ? 'connected' : 'disconnected';

				provider.on('status', ({ status }: { status: string }) => {
					connectionState = status as 'connecting' | 'connected' | 'disconnected';
				});
				provider.on('synced', () => {
					connectionState = 'connected';
				});
				provider.on('disconnect', () => {
					connectionState = 'disconnected';
				});

				providerCleanup = cleanup;
			} catch {
				// Connection failed — continue in single-player mode.
				if (ydoc !== doc) return;
				connectionState = 'disconnected';
			}
		} else {
			connectionState = 'disconnected';
		}

		if (ydoc !== doc || !draft) return;

		// After sync: if the server had no prior content for this room,
		// seed the Y.Doc with the local issue data. Otherwise the server's
		// content is already in the doc.
		if (!isYDocSeeded(doc)) {
			isSeeding = true;
			createIssueYDoc(draft.issue, doc);
			isSeeding = false;
		} else {
			const diskIssue = source.issue;
			syncDraft(doc);
			const sharedIssue = draft.issue;
			const comparable = {
				...sharedIssue,
				fields: { ...sharedIssue.fields, updatedDate: diskIssue.fields.updatedDate }
			};
			remoteUnsavedEdits = canonicalForm(comparable) !== canonicalForm(diskIssue);
			isDirty = remoteUnsavedEdits;
		}

		revision++;
	}

	function close(): void {
		activeId = null;
		draft = null;
		if (providerCleanup) {
			providerCleanup(isDirty);
			providerCleanup = null;
		}
		if (collabPresence) {
			collabPresence.destroy();
			collabPresence = null;
		}
		if (ydoc) {
			ydoc.destroy();
			ydoc = null;
		}
		if (awareness) {
			awareness.destroy();
			awareness = null;
		}
		remoteUnsavedEdits = false;
		connectionState = 'disconnected';
		isDirty = false;
		revision++;
	}

	function patchField(key: string, value: unknown): void {
		if (!draft) return;
		if (SYSTEM_KEYS.has(key)) {
			// System fields are typed and required; we coerce to a
			// FrontmatterValue and assign via `Object.assign` (which
			// widens unknown → any without a cast). We do not allow
			// `undefined` here — clearing a system field is a different
			// verb and the parser/serializer reject it.
			if (value === undefined) return;
			Object.assign(draft.issue.fields, { [key]: value });
			if (ydoc) ydoc.getMap('meta').set(key, value);
		} else {
			if (value === undefined) {
				delete draft.issue.customFields[key];
				if (ydoc) ydoc.getMap('customFields').delete(key);
			} else {
				draft.issue.customFields[key] = value as FrontmatterValue;
				if (ydoc) ydoc.getMap('customFields').set(key, value);
			}
		}
		isDirty = true;
		revision++;
	}

	function patchSection(name: string, markdown: string): void {
		if (!draft) return;

		if (ydoc) {
			const sectionsMap = ydoc.getMap('sections');
			ydoc.transact(() => {
				const ytext = sectionsMap.get(name) as Y.Text | undefined;
				if (!ytext) sectionsMap.set(name, new Y.Text(markdown));
				else {
					ytext.delete(0, ytext.length);
					ytext.insert(0, markdown);
				}
			});
		}

		const sections: IssueSection[] = draft.issue.sections;
		const existing = sections.find((s) => s.name === name);
		if (existing) {
			existing.markdown = markdown;
		} else {
			sections.push({ name, markdown });
		}
		isDirty = true;
		revision++;
	}

	async function save(): Promise<void> {
		const id = activeId;
		const doc = ydoc;
		const savedRevision = revision;
		if (id === null || draft === null) return;
		const sourcePath = draft.sourcePath;
		// We commit by overwriting the in-memory issue in the issues
		// store with our draft, then letting `issues.save()` handle
		// validate → serialize → write → reparse. Issues store's
		// `update(id, patch)` is the right verb — it captures a snapshot
		// for `discard()` and flips the dirty flag.

		try {
			issues.update(id, cloneIssueFields(draft.issue));
			await issues.save(id);
			// Remote Edit Mode (FR-16): bypass the commit queue's debounce
			// so this per-save click produces one commit on the edit branch
			// with a per-file message. The queue's `flushNow` never throws
			// — conflicts surface as `commitQueue.lastError`, which the
			// EditorPanel / EditToolbar render as an Alert. We do not gate
			// the post-save UI refresh on flush success: the in-memory issue
			// is already re-parsed and the overlay reflects the pending
			// write, so the user sees a consistent view either way.
			if (commitQueue && commitQueue.active && commitQueue.depth > 0) {
				const refreshed = issues.byId.get(id);
				const path = refreshed?.sourcePath ?? `issue ${String(id).padStart(4, '0')}`;
				await commitQueue.flushNow(`chore(quill.md): update ${path}`);
			}
		} catch (e) {
			console.error('[editor] Save failed:', e);
			return;
		}
		if (ydoc !== doc || revision !== savedRevision) return;
		const refreshed = issues.byId.get(id);
		if (!refreshed) return close();
		isDirty = false;
		remoteUnsavedEdits = false;
		connectionState = 'disconnected';
		// The room key includes the repository path. Follow file moves so
		// a later opener using the saved path joins the same room.
		if (
			providerCleanup &&
			(refreshed.sourcePath !== sourcePath || (deps.activeTeam?.() && !commitQueue?.lastError))
		) {
			await open(id);
		} else {
			draft = cloneLoaded(refreshed);
		}
	}

	async function discard(): Promise<void> {
		if (activeId === null) {
			close();
			return;
		}
		isDirty = false; // Discard should clear IndexedDB
		await open(activeId);
	}

	function getSectionYText(name: string): Y.Text | undefined {
		void revision; // Force reactivity when the Y.Doc updates via ydoc.on('update')
		return ydoc?.getMap('sections').get(name) as Y.Text | undefined;
	}

	return {
		get activeId() {
			return activeId;
		},
		get draft() {
			void revision;
			return draft;
		},
		get ydoc() {
			return ydoc;
		},
		get awareness() {
			return awareness;
		},
		get collabPresence() {
			return collabPresence;
		},
		get connectionState() {
			return connectionState;
		},
		get remoteUnsavedEdits() {
			void revision;
			return remoteUnsavedEdits;
		},
		get isDirty() {
			return isDirty;
		},
		get integrityWarning() {
			void revision;
			return draft?.issue.integrityWarning ?? false;
		},
		get errors() {
			void revision;
			if (activeId === null || draft === null) return [];
			const cfg = deps.config.config;
			if (!cfg) return [];
			const result = validateIssue(draft.issue, {
				templates: deps.templates.templates,
				config: cfg,
				allIssues: deps.issues.issues.map((li) => li.issue)
			});
			return result.errors;
		},
		open,
		close,
		patchField,
		patchSection,
		save,
		discard,
		getSectionYText
	};
}

/**
 * Build a shallow copy of an `Issue` suitable for `issues.update(id, patch)`.
 *
 * Driven by `FIELD_TO_YAML` as the single source of truth for system fields:
 * adding a new system field to `types/issue.ts` automatically flows through
 * this helper — no hand-maintained list to drift. `id` and `integrityHash`
 * are special — they stay at the top level of `Issue` (they're identity /
 * file-integrity, not frontmatter), so they go directly into `out`. All
 * other system keys (title, author, status, …) live under `issue.fields`
 * and are merged into a single nested `fields` sub-object in the patch.
 *
 * `customFields` is spread into a new map and `sections` is deep-cloned
 * element-by-element so the patch is a snapshot, not a live reference
 * to the draft.
 */
function cloneIssueFields(issue: Issue): Partial<Issue> {
	const out: Record<string, unknown> = {};
	const fieldsPatch: Record<string, unknown> = {};
	for (const camel of Object.keys(FIELD_TO_YAML)) {
		if (camel === 'id') {
			out.id = issue.id;
		} else if (camel === 'integrityHash') {
			out.integrityHash = issue.integrityHash;
		} else {
			fieldsPatch[camel] = (issue.fields as Record<string, unknown>)[camel];
		}
	}
	out.fields = fieldsPatch;
	out.customFields = { ...issue.customFields };
	out.sections = issue.sections.map((s) => ({ ...s }));
	out.integrityWarning = issue.integrityWarning;
	return out as Partial<Issue>;
}
