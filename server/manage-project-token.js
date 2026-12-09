import { teamAccess } from './team-access.js';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { createProjectTokenStore } from './project-tokens.js';

async function manage() {
	const [operation, repository] = process.argv.slice(2);
	if (
		!['set', 'delete', 'invite-admin', 'scope'].includes(operation) ||
		!/^https:\/\/(?:github\.com|gitlab\.com)\/[\w-][\w.-]*\/[\w-][\w.-]*$/.test(repository) ||
		repository.endsWith('.git')
	) {
		throw new Error(
			'Use set, delete, scope or invite-admin with the canonical HTTPS repository URL (owner/repository).'
		);
	}
	const key = process.env.QUILL_PROJECT_KEY ?? '';
	const path = process.env.QUILL_PROJECT_DB;
	if (!/^[a-f\d]{64}$/i.test(key) || !path) {
		throw new Error('Configure QUILL_PROJECT_DB and a 64-character hex QUILL_PROJECT_KEY.');
	}
	let token = '';
	if (operation === 'set') {
		if (process.stdin.isTTY) throw new Error('Pipe the project token through standard input.');
		process.stdin.setEncoding('utf8');
		for await (const chunk of process.stdin) {
			token += chunk;
			if (token.length > 4096) throw new Error('The token is too long.');
		}
		token = token.trim();
		if (!token || /\s/.test(token)) throw new Error('Expected a single token on standard input.');
	}
	process.umask(0o077);
	const db = new Database(resolve(path));
	try {
		const store = createProjectTokenStore(db, Buffer.from(key, 'hex'));
		if (operation === 'set') store.set(repository, token);
		else if (operation === 'delete') store.delete(repository);
		else if (operation === 'scope') {
			const access = teamAccess(db);
			const project = access.project(repository);
			const root = process.argv[4];
			access.setScope(project, root === 'all' ? null : root, process.argv[5] ?? 'quill-md');
			access.audit(
				project,
				'server-admin',
				'scope ' + root + ' ' + (process.argv[5] ?? 'quill-md'),
				200
			);
		} else {
			const origin = new URL(process.env.QUILL_TEAM_ORIGIN);
			if (
				origin.protocol !== 'https:' ||
				origin.origin !== process.env.QUILL_TEAM_ORIGIN ||
				!store.has(repository)
			)
				throw new Error('Configure the HTTPS team origin and project credential first.');
			const access = teamAccess(db);
			const project = access.project(repository);
			const email = (process.argv[4] ?? '').trim().toLowerCase();
			const invite = access.invite(project, email, 'admin');
			access.audit(project, 'server-admin', 'invite-admin ' + email, 200);
			console.log(origin.origin + '/#team-invite=' + invite);
		}
	} finally {
		db.close();
	}
}

manage().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
