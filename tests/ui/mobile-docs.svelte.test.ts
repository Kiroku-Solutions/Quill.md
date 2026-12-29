import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import axe from 'axe-core';
import type { StoreGraph } from '$lib/state';
import type {
	WritableDirectoryAdapter,
	ReadOnlyDirectoryAdapter
} from '$lib/adapters/directory-adapter';
import { createTodoStore } from '$lib/state/todo.svelte';
import { i18n } from '$lib/ui/i18n/store.svelte';
import WikiView from '$lib/components/WikiView.svelte';
import AdrView from '$lib/components/AdrView.svelte';
import TodoView from '$lib/components/TodoView.svelte';
import '../../src/routes/layout.css';

let activeStub: StoreGraph | null = null;

vi.mock('$lib/state', () => ({
	getStores: () => {
		if (!activeStub) {
			throw new Error('Mock: getStores() called before stub was set.');
		}
		return activeStub;
	}
}));

vi.mock('$lib/state/_context.ts', () => ({
	assertBrowser: () => {}
}));

class MockAdapter {
	files = new Map<string, string>();
	readonly id = 'mock';

	async readTextFile(path: string) {
		if (!this.files.has(path)) throw new Error(`Not found: ${path}`);
		return this.files.get(path)!;
	}

	async writeTextFile(path: string, content: string) {
		this.files.set(path, content);
	}

	async listDirectory(dir: string) {
		const prefix = `${dir}/`;
		return Array.from(this.files.keys())
			.filter((p) => p.startsWith(prefix))
			.map((p) => {
				const rel = p.slice(prefix.length);
				return {
					name: rel.split('/').pop()!,
					path: rel,
					kind: 'file' as const
				};
			});
	}

	async removeFile(path: string) {
		this.files.delete(path);
	}

	async moveFile(oldPath: string, newPath: string) {
		const content = this.files.get(oldPath);
		if (content !== undefined) {
			this.files.set(newPath, content);
			this.files.delete(oldPath);
		}
	}
}

const WIDE_MARKDOWN = `# Mobile Documentation Layout Check

| Column One | Column Two | Column Three | Column Four | Column Five | Column Six |
| --- | --- | --- | --- | --- | --- |
| VeryLongUnbreakableIdentifierValueAlpha0001 | BetaValue0002 | GammaValue0003 | DeltaValue0004 | EpsilonValue0005 | ZetaValue0006 |

\`\`\`ts
const extremelyLongUnbrokenCodeLineForMobileOverflowVerification = 'https://example.com/api/v1/workspaces/quill-md/documentation/very-long-unbroken-segment-without-spaces-0123456789';
\`\`\`
`;

const WIDE_TODO_MARKDOWN = `# Sprint Checklist

- [ ] Verify mobile touch targets across docs views
- [x] Confirm zero horizontal overflow on wide tables

| Metric | Target | Observed | Notes | Owner |
| --- | --- | --- | --- | --- |
| ViewportWidth360 | NoOverflow | VerifiedInPlaywrightChromium | VeryLongUnbreakableChecklistNoteValue1234567890 | MobileTeam |

\`\`\`bash
pnpm exec vitest run tests/ui/mobile-docs.svelte.test.ts --reporter=verbose --sequence.shuffle=false --bail=1
\`\`\`
`;

const VIEWPORTS = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 }
] as const;

describe('Mobile responsive docs views (360x800 & 390x844)', () => {
	let mockAdapter: MockAdapter;
	let mountTarget: HTMLDivElement;

	beforeEach(() => {
		mockAdapter = new MockAdapter();
		i18n.locale = 'en';
		document.body.style.backgroundColor = 'var(--background)';
		document.body.style.margin = '0';
		mountTarget = document.createElement('div');
		mountTarget.style.width = '100vw';
		mountTarget.style.height = '100vh';
		document.body.appendChild(mountTarget);
		activeStub = {
			mode: {
				mode: 'local',
				isReadOnly: false,
				localAdapter: mockAdapter as unknown as WritableDirectoryAdapter,
				remoteAdapter: null as unknown as ReadOnlyDirectoryAdapter
			},
			todo: createTodoStore(),
			ui: {
				openExport: () => {}
			}
		} as unknown as StoreGraph;
	});

	afterEach(async () => {
		mountTarget.remove();
		document.body.style.removeProperty('background-color');
		document.body.style.removeProperty('margin');
		await page.viewport(1440, 900);
	});

	it.each(VIEWPORTS)(
		'WikiView uses 100% master-detail flow at $width x $height with >=44px targets, >=16px editor font, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			mockAdapter.files.set('.quill.md/wiki/overview.md', WIDE_MARKDOWN);
			mockAdapter.files.set('.quill.md/wiki/guides/mobile-architecture.md', '# Mobile Guide');
			render(WikiView, { target: mountTarget });

			await expect.element(page.getByRole('button', { name: 'overview.md' })).toBeVisible();

			const root = page.getByTestId('wiki-view').element() as HTMLElement;
			const listPane = page.getByTestId('wiki-list-pane').element() as HTMLElement;
			const editorPane = page.getByTestId('wiki-editor-pane').element() as HTMLElement;

			// Initial mobile state: list fills 100% canvas, editor hidden
			expect(getComputedStyle(listPane).display).not.toBe('none');
			expect(getComputedStyle(editorPane).display).toBe('none');
			expect(listPane.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 32);
			expect(listPane.getBoundingClientRect().height).toBeGreaterThanOrEqual(height - 32);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);

			if (width === 360) {
				const fileBtn = page.getByRole('button', { name: 'overview.md' }).element() as HTMLElement;
				const folderBtn = page.getByRole('button', { name: 'guides' }).element() as HTMLElement;
				const exportAllBtn = page
					.getByRole('button', { name: 'Export All' })
					.element() as HTMLElement;
				const newPageBtn = page
					.getByRole('button', { name: 'New Wiki Page' })
					.element() as HTMLElement;

				for (const btn of [fileBtn, folderBtn, exportAllBtn, newPageBtn]) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
				for (const iconBtn of [exportAllBtn, newPageBtn]) {
					expect(iconBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
				}
			}

			// Tap file -> editor fills 100% canvas, list hidden
			await page.getByRole('button', { name: 'overview.md' }).click();
			await expect
				.poll(() => document.querySelector('[data-testid="markdown-preview"] table') !== null, {
					timeout: 2000,
					interval: 25
				})
				.toBe(true);

			expect(getComputedStyle(listPane).display).toBe('none');
			expect(getComputedStyle(editorPane).display).not.toBe('none');
			expect(editorPane.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 32);
			expect(editorPane.getBoundingClientRect().height).toBeGreaterThanOrEqual(height - 32);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const backBtn = page.getByTestId('wiki-back-to-list').element() as HTMLElement;
			expect(backBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(backBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);

			if (width === 360) {
				const writeTab = page.getByRole('button', { name: 'Write' }).element() as HTMLElement;
				const previewTab = page.getByRole('button', { name: 'Preview' }).element() as HTMLElement;
				for (const btn of [writeTab, previewTab]) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
			}

			const results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			if (width === 360) {
				await page.getByRole('button', { name: 'Write' }).click();
				await expect
					.poll(() => root.querySelector('.cm-content') !== null, { timeout: 2000, interval: 25 })
					.toBe(true);
				const cmContent = root.querySelector<HTMLElement>('.cm-content')!;
				expect(parseFloat(getComputedStyle(cmContent).fontSize)).toBeGreaterThanOrEqual(16);
				expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			}

			// Tap Back -> returns to 100% list pane, editor hidden again
			await page.getByTestId('wiki-back-to-list').click();
			expect(getComputedStyle(listPane).display).not.toBe('none');
			expect(getComputedStyle(editorPane).display).toBe('none');
		}
	);

	it.each(VIEWPORTS)(
		'AdrView uses 100% master-detail flow at $width x $height with >=44px targets, >=16px editor font, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			mockAdapter.files.set('.quill.md/adr/0001-mobile-shell.md', WIDE_MARKDOWN);
			mockAdapter.files.set('.quill.md/adr/architecture/0002-storage.md', '# Storage ADR');
			render(AdrView, { target: mountTarget });

			await expect
				.element(page.getByRole('button', { name: '0001-mobile-shell.md' }))
				.toBeVisible();

			const root = page.getByTestId('adr-view').element() as HTMLElement;
			const listPane = page.getByTestId('adr-list-pane').element() as HTMLElement;
			const editorPane = page.getByTestId('adr-editor-pane').element() as HTMLElement;

			// Initial mobile state: list fills 100% canvas, editor hidden
			expect(getComputedStyle(listPane).display).not.toBe('none');
			expect(getComputedStyle(editorPane).display).toBe('none');
			expect(listPane.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 32);
			expect(listPane.getBoundingClientRect().height).toBeGreaterThanOrEqual(height - 32);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);

			if (width === 360) {
				const fileBtn = page
					.getByRole('button', { name: '0001-mobile-shell.md' })
					.element() as HTMLElement;
				const newAdrBtn = page.getByRole('button', { name: 'New ADR' }).element() as HTMLElement;

				for (const btn of [fileBtn, newAdrBtn]) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
				expect(newAdrBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
			}

			// Tap ADR -> editor fills 100% canvas, list hidden
			await page.getByRole('button', { name: '0001-mobile-shell.md' }).click();
			await expect
				.poll(() => document.querySelector('[data-testid="markdown-preview"] table') !== null, {
					timeout: 2000,
					interval: 25
				})
				.toBe(true);

			expect(getComputedStyle(listPane).display).toBe('none');
			expect(getComputedStyle(editorPane).display).not.toBe('none');
			expect(editorPane.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 32);
			expect(editorPane.getBoundingClientRect().height).toBeGreaterThanOrEqual(height - 32);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const backBtn = page.getByTestId('adr-back-to-list').element() as HTMLElement;
			expect(backBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(backBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);

			if (width === 360) {
				const writeTab = page.getByRole('button', { name: 'Write' }).element() as HTMLElement;
				const previewTab = page.getByRole('button', { name: 'Preview' }).element() as HTMLElement;
				for (const btn of [writeTab, previewTab]) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
			}

			const results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			if (width === 360) {
				await page.getByRole('button', { name: 'Write' }).click();
				await expect
					.poll(() => root.querySelector('.cm-content') !== null, { timeout: 2000, interval: 25 })
					.toBe(true);
				const cmContent = root.querySelector<HTMLElement>('.cm-content')!;
				expect(parseFloat(getComputedStyle(cmContent).fontSize)).toBeGreaterThanOrEqual(16);
				expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			}

			// Tap Back -> returns to 100% list pane, editor hidden again
			await page.getByTestId('adr-back-to-list').click();
			expect(getComputedStyle(listPane).display).not.toBe('none');
			expect(getComputedStyle(editorPane).display).toBe('none');
		}
	);

	it.each(VIEWPORTS)(
		'TodoView uses 100% master-detail flow at $width x $height with Rename/Delete >=44x44px, >=16px editor font, and zero axe violations',
		async ({ width, height }) => {
			await page.viewport(width, height);
			mockAdapter.files.set('.quill.md/todos/sprint.md', WIDE_TODO_MARKDOWN);
			mockAdapter.files.set('.quill.md/todos/backlog.md', '# Backlog\n- [ ] Follow up');
			render(TodoView, { target: mountTarget });

			await expect.element(page.getByRole('button', { name: 'Sprint Checklist' })).toBeVisible();

			const root = page.getByTestId('todo-view').element() as HTMLElement;
			const listPane = page.getByTestId('todo-list-pane').element() as HTMLElement;
			const editorPane = page.getByTestId('todo-editor-pane').element() as HTMLElement;

			// Initial mobile state: list fills 100% canvas, editor hidden even though first list is auto-selected
			expect(getComputedStyle(listPane).display).not.toBe('none');
			expect(getComputedStyle(editorPane).display).toBe('none');
			expect(listPane.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 32);
			expect(listPane.getBoundingClientRect().height).toBeGreaterThanOrEqual(height - 32);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);

			if (width === 360) {
				const newListBtn = page
					.getByRole('button', { name: 'New List', exact: true })
					.element() as HTMLElement;
				const listRowBtn = page
					.getByRole('button', { name: 'Sprint Checklist' })
					.element() as HTMLElement;
				expect(newListBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
				expect(newListBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				expect(listRowBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			}

			// Tap To-Do list -> editor fills 100% canvas, list hidden
			await page.getByRole('button', { name: 'Sprint Checklist' }).click();
			await expect
				.poll(() => document.querySelector('[data-testid="markdown-preview"] table') !== null, {
					timeout: 2000,
					interval: 25
				})
				.toBe(true);

			expect(getComputedStyle(listPane).display).toBe('none');
			expect(getComputedStyle(editorPane).display).not.toBe('none');
			expect(editorPane.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 32);
			expect(editorPane.getBoundingClientRect().height).toBeGreaterThanOrEqual(height - 32);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

			const backBtn = page.getByTestId('todo-back-to-list').element() as HTMLElement;
			expect(backBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
			expect(backBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);

			if (width === 360) {
				const renameBtn = page.getByRole('button', { name: 'Rename' }).element() as HTMLElement;
				const deleteBtn = page.getByRole('button', { name: 'Delete' }).element() as HTMLElement;
				const writeTab = page.getByRole('button', { name: 'Write' }).element() as HTMLElement;
				const previewTab = page.getByRole('button', { name: 'Preview' }).element() as HTMLElement;

				for (const iconBtn of [renameBtn, deleteBtn]) {
					const rect = iconBtn.getBoundingClientRect();
					expect(rect.width).toBeGreaterThanOrEqual(44);
					expect(rect.height).toBeGreaterThanOrEqual(44);
				}
				for (const btn of [writeTab, previewTab]) {
					expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
				}
			}

			const results = await axe.run(root, { rules: { region: { enabled: false } } });
			expect(results.violations).toEqual([]);

			if (width === 360) {
				await page.getByRole('button', { name: 'Write' }).click();
				await expect
					.poll(() => root.querySelector('.cm-content') !== null, { timeout: 2000, interval: 25 })
					.toBe(true);
				const cmContent = root.querySelector<HTMLElement>('.cm-content')!;
				expect(parseFloat(getComputedStyle(cmContent).fontSize)).toBeGreaterThanOrEqual(16);
				expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
			}

			// Tap Back -> returns to 100% list pane, editor hidden again
			await page.getByTestId('todo-back-to-list').click();
			expect(getComputedStyle(listPane).display).not.toBe('none');
			expect(getComputedStyle(editorPane).display).toBe('none');
		}
	);
});
