import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const authTagLength = 16;

// Bind each encrypted token to its repository so rows cannot be swapped between projects.
export function createProjectTokenStore(db, key) {
	if (!Buffer.isBuffer(key) || key.length !== 32) {
		throw new Error('A 32-byte project encryption key is required.');
	}
	db.exec(`CREATE TABLE IF NOT EXISTS project_tokens (
		repository TEXT PRIMARY KEY,
		nonce BLOB NOT NULL,
		tag BLOB NOT NULL,
		ciphertext BLOB NOT NULL
	)`);
	const save = db.prepare(`INSERT INTO project_tokens (repository, nonce, tag, ciphertext)
		VALUES (?, ?, ?, ?)
		ON CONFLICT(repository) DO UPDATE SET nonce = excluded.nonce,
			tag = excluded.tag, ciphertext = excluded.ciphertext`);
	const find = db.prepare('SELECT nonce, tag, ciphertext FROM project_tokens WHERE repository = ?');
	const remove = db.prepare('DELETE FROM project_tokens WHERE repository = ?');

	return {
		set(repository, token) {
			if (typeof token !== 'string' || !token.trim()) throw new Error('A token is required.');
			const nonce = randomBytes(12);
			const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength });
			cipher.setAAD(Buffer.from(repository));
			const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
			save.run(repository, nonce, cipher.getAuthTag(), ciphertext);
		},
		has(repository) {
			return Boolean(db.prepare('SELECT 1 FROM project_tokens WHERE repository=?').get(repository));
		},
		get(repository) {
			const row = find.get(repository);
			if (!row) return null;
			const decipher = createDecipheriv('aes-256-gcm', key, row.nonce, { authTagLength });
			decipher.setAAD(Buffer.from(repository));
			decipher.setAuthTag(row.tag);
			return Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString('utf8');
		},
		delete(repository) {
			remove.run(repository);
		}
	};
}
