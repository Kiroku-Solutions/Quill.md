import assert from 'node:assert/strict';
import { test } from 'node:test';
import { teamEmailSender } from './team-email.js';

test('uses authenticated SMTP with required STARTTLS and sends the link to one mailbox', async () => {
	let mail;
	const send = teamEmailSender(
		{
			host: 'smtp.example.org',
			user: 'quill@example.org',
			password: 'fixture-password',
			from: 'quill@example.org'
		},
		(options) => {
			assert.equal(options.host, 'smtp.example.org');
			assert.equal(options.port, 587);
			assert.equal(options.secure, false);
			assert.equal(options.requireTLS, true);
			assert.deepEqual(options.auth, { user: 'quill@example.org', pass: 'fixture-password' });
			return {
				sendMail: async (message) => {
					mail = message;
					return { accepted: ['admin@example.org'] };
				}
			};
		}
	);
	const link = 'https://quill.example.org/#team-email=fixture';
	await send({ to: 'admin@example.org', purpose: 'login', language: 'es', link });
	assert.equal(mail.from, 'quill@example.org');
	assert.equal(mail.to, 'admin@example.org');
	assert.match(mail.subject, /iniciar sesión/);
	assert.ok(mail.text.includes(link));
});

test('uses implicit TLS on port 465 and surfaces delivery failures', async () => {
	const send = teamEmailSender(
		{ host: 'smtp.example.org', port: '465', from: 'quill@example.org' },
		(options) => {
			assert.equal(options.port, 465);
			assert.equal(options.secure, true);
			assert.equal(options.auth, undefined);
			return { sendMail: async () => ({ accepted: [] }) };
		}
	);
	await assert.rejects(
		send({ to: 'admin@example.org', purpose: 'verify', link: 'https://quill.example.org/' }),
		/Team email delivery failed/
	);
	assert.equal(teamEmailSender({}), undefined);
	assert.throws(() => teamEmailSender({ host: 'smtp.example.org' }), /SMTP/);
});
