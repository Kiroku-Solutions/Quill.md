import { test, expect } from '@playwright/test';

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
	await page.getByRole('button', { name: 'Project access', exact: true }).click();
	await page.getByLabel('Member email').fill('reader@example.org');
	await page.getByRole('button', { name: 'Create sign-in link' }).click();
	await expect(page.getByLabel(/Share this single-use link/)).toHaveValue(/#team-invite=Z{43}$/);
	expect(await page.evaluate(() => sessionStorage.getItem('quill-md.remote-pat'))).toBeNull();
	await page.reload();
	await expect(page.getByRole('button', { name: 'Project access', exact: true })).toBeVisible();
	await page.getByTestId('toolbar-session-menu').filter({ visible: true }).click();
	await page.getByTestId('toolbar-signout').filter({ visible: true }).click();
	await expect(page).toHaveURL(/\/$/);
	expect(signedIn).toBe(false);
});

test('renews a team session when a user returns to an open workspace', async ({ page }) => {
	const start = Date.now();
	const day = 86400000;
	const member = {
		project: '8c622c73-fe27-48f2-af6f-3bfb98cb1b51',
		role: 'reader',
		branch: 'quill-md',
		issueRoot: null,
		email: 'reader@example.org',
		repository: 'https://github.com/demo/board',
		sessionExpiresAt: start + 7 * day
	};
	let renewals = 0;
	await page.clock.install({ time: start });
	await page.route('**/api/team/**', async (route) => {
		const action = new URL(route.request().url()).pathname.split('/').pop();
		if (action === 'projects') await route.fulfill({ json: [member] });
		else if (action === 'snapshot') {
			await route.fulfill({
				json: {
					sha: 'a'.repeat(40),
					files: [
						{ path: '.quill.md/config.json', content: JSON.stringify(config), sha: 'b'.repeat(40) }
					],
					member
				}
			});
		} else if (action === 'session' && route.request().method() === 'POST') {
			renewals++;
			await route.fulfill({ json: { sessionExpiresAt: start + 13 * day } });
		} else await route.fulfill({ status: 403 });
	});
	await page.goto('/');
	await page.getByRole('button', { name: /demo.*board/ }).click();
	await expect(page).toHaveURL(/\/remote/);
	const expiry = page.getByTestId('team-session-expiry');
	await expect(expiry).toHaveCount(0);
	await page.clock.fastForward(6 * day + 1000);
	await expect(expiry).toContainText('Your Quill session expires');
	expect(renewals).toBe(0);

	await page.keyboard.press('Shift');
	await expect(expiry).toHaveCount(0);
	await page.keyboard.press('Shift');
	expect(renewals).toBe(1);
});

test('warns before session expiry and signs an administrator back in with an email link', async ({
	page
}) => {
	const member = {
		project: '8c622c73-fe27-48f2-af6f-3bfb98cb1b51',
		role: 'admin',
		branch: 'quill-md',
		issueRoot: null,
		email: 'owner@example.org',
		repository: 'https://github.com/demo/board',
		emailLoginAvailable: true,
		emailVerified: false,
		sessionExpiresAt: Date.now() + 60 * 60_000
	};
	const verificationKey = 'V'.repeat(43);
	const loginKey = 'L'.repeat(43);
	let signedIn = true;
	let sentVerification = false;
	let sentLogin = false;
	await page.route('**/api/team/**', async (route) => {
		const request = route.request();
		const action = new URL(request.url()).pathname.split('/').pop();
		if (action === 'projects') {
			await route.fulfill({
				json: signedIn ? [member] : [],
				headers: { 'x-quill-email-login': 'enabled' }
			});
		} else if (action === 'snapshot' && signedIn) {
			await route.fulfill({
				json: {
					sha: 'a'.repeat(40),
					files: [
						{ path: '.quill.md/config.json', content: JSON.stringify(config), sha: 'b'.repeat(40) }
					],
					member
				}
			});
		} else if (action === 'verify-email' && signedIn) {
			sentVerification = true;
			await route.fulfill({ json: {} });
		} else if (action === 'login-link' && member.emailVerified) {
			const { email, repository } = request.postDataJSON();
			sentLogin = email === member.email && repository === member.repository;
			await route.fulfill({ json: {} });
		} else if (action === 'email-link') {
			const { key } = request.postDataJSON();
			if (key === verificationKey && sentVerification && signedIn) {
				member.emailVerified = true;
			} else if (key === loginKey && sentLogin && !signedIn) {
				signedIn = true;
				member.sessionExpiresAt = Date.now() + 7 * 86400000;
			} else {
				await route.fulfill({ status: 403 });
				return;
			}
			await route.fulfill({ json: { project: member.project } });
		} else {
			await route.fulfill({ status: 403 });
		}
	});

	await page.goto('/');
	await page.getByRole('button', { name: /demo.*board/ }).click();
	await expect(page.getByTestId('team-session-expiry')).toContainText('Your Quill session expires');
	await page.getByRole('button', { name: 'Verify recovery email' }).click();
	await expect(
		page.getByText('Open the verification link from your email in this browser.')
	).toBeVisible();

	await page.goto('/#team-email=' + verificationKey);
	await expect(page).toHaveURL(/\/$/);
	await page.getByRole('button', { name: 'Continue with email link' }).click();
	await expect(page).toHaveURL(/\/remote/);
	await expect(page.getByRole('button', { name: 'Verify recovery email' })).toHaveCount(0);

	signedIn = false;
	await page.goto('/');
	await page.getByRole('button', { name: 'Sign back in' }).click();
	const login = page.locator('#team-login-form');
	await login
		.getByLabel('Repository URL (GitHub or GitLab)', { exact: true })
		.fill(member.repository);
	await login.getByLabel('Admin email', { exact: true }).fill(member.email);
	await login.getByRole('button', { name: 'Send sign-in link' }).click();
	await expect(page.getByText(/a single-use link will arrive shortly/)).toBeVisible();

	await page.goto('/#team-email=' + loginKey);
	await page.getByRole('button', { name: 'Continue with email link' }).click();
	await expect(page).toHaveURL(/\/remote/);
	await expect(page.getByTestId('team-session-expiry')).toHaveCount(0);
});
