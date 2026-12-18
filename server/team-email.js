import nodemailer from 'nodemailer';
import copy from './team-email-copy.json' with { type: 'json' };

export function teamEmailSender(
	{ host, port, user, password, from },
	createTransport = nodemailer.createTransport
) {
	if (!host && !port && !user && !password && !from) return undefined;
	const smtpPort = Number(port || 587);
	if (
		!host ||
		!from ||
		Boolean(user) !== Boolean(password) ||
		!Number.isInteger(smtpPort) ||
		smtpPort < 1 ||
		smtpPort > 65535
	)
		throw new Error('Invalid team SMTP configuration');

	const secure = smtpPort === 465;
	const transport = createTransport({
		host,
		port: smtpPort,
		secure,
		requireTLS: !secure,
		...(user ? { auth: { user, pass: password } } : {}),
		connectionTimeout: 10000,
		greetingTimeout: 10000,
		socketTimeout: 15000,
		disableFileAccess: true,
		disableUrlAccess: true,
		maxRecipients: 1
	});
	return async ({ to, purpose, language, link }) => {
		const localized = language === 'es' ? copy.es : copy.en;
		const { subject, instructions } = localized[purpose];
		const result = await transport.sendMail({
			from,
			to,
			subject,
			text: [instructions, link, localized.expiry].join('\n\n')
		});
		if (result.accepted.length !== 1) throw new Error('Team email delivery failed');
	};
}
