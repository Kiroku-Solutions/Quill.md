import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createProjectTokenStore } from './project-tokens.js';

test('project credentials are isolated, encrypted, replaceable and revocable', (t) => {
	const db = new Database(':memory:');
	t.after(() => db.close());
	const key = randomBytes(32);
	const store = createProjectTokenStore(db, key);
	const first = 'https://github.com/team/first';
	const second = 'https://gitlab.com/team/second';
	store.set(first, 'first test credential');
	store.set(second, 'second test credential');
	store.set(first, 'replacement credential');

	const persisted = db
		.prepare('SELECT ciphertext FROM project_tokens WHERE repository = ?')
		.get(first);
	assert.ok(!persisted.ciphertext.includes(Buffer.from('replacement credential')));
	assert.equal(createProjectTokenStore(db, key).get(first), 'replacement credential');
	assert.equal(store.get(second), 'second test credential');
	assert.throws(() => createProjectTokenStore(db, randomBytes(32)).get(first));
	store.delete(second);
	assert.equal(store.get(second), null);

	db.prepare('UPDATE project_tokens SET repository = ? WHERE repository = ?').run(second, first);
	assert.throws(() => store.get(second));
});
