import { test, expect, type Page } from '@playwright/test';
import { Server } from '@hocuspocus/server';
import { parseIssueFile } from '../../src/lib/services/parser';
import { serializeIssue } from '../../src/lib/services/serializer';

const issueFile = '42-redirect-after-sign-in.md';
const issueText = `---
id: "42"
issue_type: bug
status: open
title: Redirect after sign-in
author: jane
assignee: jane
creation_date: 2024-01-01
updated_date: 2024-01-01
---
<!-- [SECTION_START: Acceptance criteria] -->
Return to the previous page.
<!-- [SECTION_END: Acceptance criteria] -->`;

const mockFSAScript = (serverUrl: string, name: string, markdown: string) => `
	localStorage.setItem('quill.md.collabName', ${JSON.stringify(name)});
	const originalPut = IDBObjectStore.prototype.put;
	IDBObjectStore.prototype.put = function(value, key) {
		if (value && typeof value === 'object' && value.handle && value.handle.kind === 'directory') {
			const req = {
				readyState: 'done',
				result: undefined,
				error: null,
				onsuccess: null,
				onerror: null,
				addEventListener: function(type, cb) {
					if (type === 'success') {
						setTimeout(() => cb({ target: req }), 0);
					}
				}
			};
			setTimeout(() => {
				if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
			}, 0);
			return req;
		}
		return originalPut.call(this, value, key);
	};

	window.showDirectoryPicker = async () => {
		const tree = {
			'.quill.md': {
				'config.json': JSON.stringify({
					product_goal: '',
					definition_of_done: [],
					default_status: 'open',
					statuses: [
						{ id: 'open', name: 'Open', color: '#64748b', category: 'todo' },
						{ id: 'in_progress', name: 'In progress', color: '#ca8a04', category: 'doing' }
					],
					labels: [],
					users: [{ id: 'jane', name: 'Jane' }, { id: 'leo', name: 'Leo' }],
					kanban: { columns: ['open', 'in_progress'] },
					gantt: { group_by: 'none', default_view: 'month' },
					remote: {},
					collaboration: { enabled: true, server_url: ${JSON.stringify(serverUrl)} }
				}),
				'templates': {
					'bug.json': JSON.stringify({
						id: 'bug',
						name: 'Bug',
						icon: 'bug',
						color: '#ff0000',
						default_status: 'open',
						fields: [{ id: 1, key: 'title', name: 'Title', type: 'text', obligatory: true }],
						sections: [{ id: 1, key: 'acceptance_criteria', name: 'Acceptance criteria', obligatory: false }]
					})
				},
				'issues': {
					'open': { ${JSON.stringify(issueFile)}: ${JSON.stringify(markdown)} }
				}
			}
		};

		// Attach tree to window so we can inspect it in tests
		window.__MOCK_FSA_TREE = tree;

		function createDirHandle(name, obj) {
			return {
				kind: 'directory',
				name,
				queryPermission: async () => 'granted',
				requestPermission: async () => 'granted',
				removeEntry: async (name) => { delete obj[name]; },
				getFileHandle: async (fileName, opts) => {
					if (!(fileName in obj)) {
						if (opts?.create) {
							obj[fileName] = '';
						} else {
							const err = new Error('Not found');
							err.name = 'NotFoundError';
							throw err;
						}
					}
					const content = obj[fileName];
					if (typeof content !== 'string') {
						const err = new Error('Type mismatch');
						err.name = 'TypeMismatchError';
						throw err;
					}
					return {
						kind: 'file',
						name: fileName,
						getFile: async () => new File([obj[fileName]], fileName),
						createWritable: async () => ({
							write: async (data) => {
								if (typeof data === 'string') {
									obj[fileName] = data;
								} else if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
									obj[fileName] = new TextDecoder().decode(data);
								} else if (data && data.type === 'write') {
									// FSA write() can take { type: 'write', data: ... }
									if (typeof data.data === 'string') {
										obj[fileName] = data.data;
									} else if (data.data instanceof ArrayBuffer || ArrayBuffer.isView(data.data)) {
										obj[fileName] = new TextDecoder().decode(data.data);
									}
								}
							},
							close: async () => {}
						})
					};
				},
				getDirectoryHandle: async (dirName, opts) => {
					if (!(dirName in obj)) {
						if (opts?.create) {
							obj[dirName] = {};
						} else {
							const err = new Error('Not found');
							err.name = 'NotFoundError';
							throw err;
						}
					}
					const content = obj[dirName];
					if (typeof content === 'string') {
						const err = new Error('Type mismatch');
						err.name = 'TypeMismatchError';
						throw err;
					}
					return createDirHandle(dirName, content);
				},
				entries: async function* () {
					for (const [key, value] of Object.entries(obj)) {
						if (typeof value === 'string') {
							yield [key, {
								kind: 'file',
								name: key,
								getFile: async () => new File([value], key)
							}];
						} else {
							yield [key, createDirHandle(key, value)];
						}
					}
				}
			};
		}

		return createDirHandle('mock-quill-repo', tree);
	};
`;

async function openIssue(page: Page, serverUrl: string, name: string): Promise<void> {
	const { issue } = await parseIssueFile(issueText, '.quill.md/issues/open/' + issueFile);
	await page.addInitScript(mockFSAScript(serverUrl, name, await serializeIssue(issue)));
	await page.goto('/');
	await page.getByRole('button', { name: 'Open local folder', exact: true }).click();
	await page.getByText('Redirect after sign-in', { exact: true }).click();
	await expect(page.getByTestId('editor-panel')).toBeVisible();
}

test('shows remote presence, metadata and Markdown edits across independent sessions', async ({
	browser,
	baseURL,
	page: jane
}, testInfo) => {
	const server = new Server({ port: 0, address: '127.0.0.1', quiet: true });
	await server.listen();
	const url = `ws://127.0.0.1:${server.address.port}`;
	const leo = await browser.newPage({ baseURL });

	try {
		await openIssue(jane, url, 'Jane');
		await expect.poll(() => server.hocuspocus.documents.size).toBe(1);
		await expect
			.poll(() => {
				const [doc] = server.hocuspocus.documents.values();
				return doc?.getMap('meta').get('id');
			})
			.toBe('42');
		await openIssue(leo, url, 'Leo');

		const janePanel = jane.getByTestId('editor-panel');
		const leoPanel = leo.getByTestId('editor-panel');
		await expect(janePanel.getByTestId('presence-bar').getByTitle('Leo')).toBeVisible();
		await expect(leoPanel.getByTestId('presence-bar').getByTitle('Jane')).toBeVisible();
		await expect(janePanel.getByTestId('editor-panel-discard')).toHaveCount(0);

		await leoPanel.getByRole('tab', { name: 'Write' }).click();
		const status = janePanel.getByRole('combobox', { name: 'Status' });
		await status.focus();
		await expect(leoPanel.getByTestId('editor-status').getByTitle('Jane')).toBeVisible();
		await status.selectOption('in_progress');
		await expect(leoPanel.getByRole('combobox', { name: 'Status' })).toHaveValue('in_progress');
		if (process.env.QUILL_CAPTURE_COLLAB === '1') {
			await leoPanel.screenshot({ path: testInfo.outputPath('collab-field-focus.png') });
		}

		const assignee = janePanel.getByRole('combobox', { name: 'Assignee' });
		await assignee.focus();
		await expect(leoPanel.getByTestId('editor-status').getByTitle('Jane')).toHaveCount(0);
		await expect(leoPanel.getByTestId('editor-assignee').getByTitle('Jane')).toBeVisible();
		await assignee.selectOption('leo');
		await expect(leoPanel.getByRole('combobox', { name: 'Assignee' })).toHaveValue('leo');

		await janePanel.getByRole('tab', { name: 'Write' }).click();
		await expect(leoPanel.getByTestId('editor-assignee').getByTitle('Jane')).toHaveCount(0);
		const janeText = janePanel.getByTestId('codemirror-editor').getByRole('textbox');
		const leoText = leoPanel.getByTestId('codemirror-editor').getByRole('textbox');
		await expect(janeText).toContainText('Return to the previous page.');
		await expect(leoText).toContainText('Return to the previous page.');

		await leoText.press('Control+End');
		await leoText.press('Enter');
		await leoText.pressSequentially('- Preserve the current filters.');
		await expect(janeText).toContainText('Preserve the current filters.');
		const caret = janePanel.locator('.cm-ySelectionInfo', { hasText: 'Leo' });
		await expect(caret).toBeVisible();
		await expect(caret).toHaveCSS('opacity', '1');
		if (process.env.QUILL_CAPTURE_COLLAB === '1') {
			await janePanel.screenshot({ path: testInfo.outputPath('collab-desktop.png') });
			await jane.getByRole('button', { name: 'Switch to dark theme' }).press('Enter');
			await jane.setViewportSize({ width: 390, height: 844 });
			await expect(jane.locator('html')).toHaveClass(/\bdark\b/);
			await expect(janePanel.getByTestId('editor-panel-footer-close')).toBeHidden();
			await janePanel.screenshot({ path: testInfo.outputPath('collab-mobile.png') });
		}

		await janePanel.getByRole('tab', { name: 'Preview' }).click();
		await expect(janePanel.getByText('Preserve the current filters.')).toBeVisible();
		await expect(leoPanel.getByTestId('editor-panel-close')).toHaveAccessibleName(
			'Leave shared draft'
		);
		await leoPanel.getByTestId('editor-panel-close').click();
		await expect(leoPanel).toHaveCount(0);
		await expect(janePanel.getByText('Preserve the current filters.')).toBeVisible();
		await leo.getByText('Redirect after sign-in', { exact: true }).click();
		await expect(janePanel.getByTestId('presence-bar').getByTitle('Leo')).toBeVisible();

		const save = janePanel.getByTestId('editor-panel-save');
		await expect(save).toBeEnabled();
		await save.click();
		await expect(save).toBeDisabled();
		await expect(janePanel.getByTestId('presence-bar').getByTitle('Leo')).toBeVisible();
		const saved = await jane.evaluate(() => {
			const mock = window as Window & {
				__MOCK_FSA_TREE?: { '.quill.md': { issues: Record<string, unknown> } };
			};
			return JSON.stringify(mock.__MOCK_FSA_TREE?.['.quill.md'].issues);
		});
		expect(saved).toContain('Preserve the current filters.');
		expect(saved).toContain('status: in_progress');
		expect(saved).toContain('assignee: leo');
		expect(server.hocuspocus.documents.size).toBe(1);

		await janePanel.getByRole('tab', { name: 'Form' }).click();
		await janePanel.getByRole('textbox', { name: 'Title' }).fill('Return after sign-in');
		await save.click();
		await expect.poll(() => server.hocuspocus.documents.size).toBe(2);
		await expect(janePanel.getByRole('heading', { name: 'Return after sign-in' })).toBeVisible();
	} finally {
		await leo.close();
		await jane.close();
		await server.destroy();
	}
});
