import { test, expect } from '@playwright/test';
test('opens a team invitation, manages readers, restores the board and signs out without a PAT', async ({
	page
}) => {
	const member = {
		project: '8c622c73-fe27-48f2-af6f-3bfb98cb1b51',
		role: 'admin',
		branch: 'quill-md',
		issueRoot: null,
		email: 'owner@example.org',
		repository: 'https://github.com/demo/board'
	};
	let signedIn = false;
	const config = {
		product_goal: 'Team',
		definition_of_done: [],
		default_status: 'open',
		statuses: [{ id: 'open', name: 'Open', category: 'todo', color: '#555555' }],
		labels: [],
		users: [],
		kanban: { columns: ['open'] },
		gantt: { group_by: 'none', default_view: 'month' },
		remote: {}
	};
	await page.route('**/api/team/**', async (route) => {
		const action = new URL(route.request().url()).pathname.split('/').pop();
		let json: unknown;
		if (action === 'projects') json = signedIn ? [member] : [];
		else if (action === 'redeem') {
			signedIn = true;
			json = { project: member.project };
		} else if (action === 'snapshot' && signedIn)
			json = {
				sha: 'a'.repeat(40),
				files: [
					{ path: '.quill.md/config.json', content: JSON.stringify(config), sha: 'b'.repeat(40) }
				],
				member
			};
		else if (action === 'members') json = [member];
		else if (action === 'invite') json = { key: 'Z'.repeat(43) };
		else if (action === 'logout') {
			signedIn = false;
			json = {};
		} else {
			await route.fulfill({ status: 403 });
			return;
		}
		await route.fulfill({ json });
	});
	await page.goto('/#team-invite=' + 'A'.repeat(43));
	await page.getByRole('button', { name: 'Accept project invitation' }).click();
	await expect(page).toHaveURL(/\/remote/);
	await page.getByText('Project access', { exact: true }).click();
	await page.getByLabel('Member email').fill('reader@example.org');
	await page.getByRole('button', { name: 'Create sign-in link' }).click();
	await expect(page.getByLabel(/Share this single-use link/)).toHaveValue(/#team-invite=Z{43}$/);
	expect(await page.evaluate(() => sessionStorage.getItem('quill-md.remote-pat'))).toBeNull();
	await page.reload();
	await expect(page.getByText('Project access', { exact: true })).toBeVisible();
	await page.getByTestId('toolbar-session-menu').filter({ visible: true }).click();
	await page.getByTestId('toolbar-signout').filter({ visible: true }).click();
	await expect(page).toHaveURL(/\/$/);
	expect(signedIn).toBe(false);
});
