<script lang="ts">
	import { onMount } from 'svelte';
	import { teamRequest, type TeamMember } from '$lib/adapters/team';
	import { Alert, Button } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { i18n } from '$lib/ui/i18n/store.svelte';

	let { member }: { member: TeamMember } = $props();
	let now = $state(Date.now());
	let busy = $state(false);
	let status = $state('');
	let error = $state('');
	let renewedExpiry = $state(0);
	const day = 24 * 60 * 60 * 1000;
	const sessionExpiresAt = $derived(Math.max(member.sessionExpiresAt ?? 0, renewedExpiry));
	const untilExpiry = $derived(sessionExpiresAt ? sessionExpiresAt - now : Infinity);
	const expiresSoon = $derived(untilExpiry <= day);
	const expired = $derived(untilExpiry <= 0);
	const canVerify = $derived(
		member.emailLoginAvailable && member.role === 'admin' && !member.emailVerified && !expired
	);
	const canSignIn = $derived(
		member.emailLoginAvailable && member.role === 'admin' && member.emailVerified
	);
	const expiryDate = $derived(
		sessionExpiresAt
			? new Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
					sessionExpiresAt
				)
			: ''
	);

	onMount(() => {
		const update = () => (now = Date.now());
		let nextAttempt = 0;
		let renewing = false;
		async function renewOnActivity() {
			if (document.visibilityState !== 'visible' || renewing || !sessionExpiresAt) return;
			const time = Date.now();
			if (time < nextAttempt || sessionExpiresAt - time > 6 * day) return;
			now = time;
			nextAttempt = time + 60_000;
			renewing = true;
			try {
				const result = await teamRequest<{ sessionExpiresAt: number }>(
					encodeURIComponent(member.project) + '/session',
					{}
				);
				renewedExpiry = result.sessionExpiresAt;
			} catch {
				// Keep the expiry notice accurate if the proxy is unreachable or the session ended.
			} finally {
				renewing = false;
			}
		}
		const activityEvents = ['focus', 'pointerdown', 'keydown', 'wheel'] as const;
		const timer = setInterval(update, 15_000);
		for (const event of activityEvents) window.addEventListener(event, renewOnActivity);
		document.addEventListener('visibilitychange', renewOnActivity);
		return () => {
			clearInterval(timer);
			for (const event of activityEvents) window.removeEventListener(event, renewOnActivity);
			document.removeEventListener('visibilitychange', renewOnActivity);
		};
	});

	async function sendLink() {
		if (busy) return;
		busy = true;
		status = '';
		error = '';
		try {
			await teamRequest(
				canVerify ? encodeURIComponent(member.project) + '/verify-email' : 'login-link',
				{ repository: member.repository, email: member.email, language: i18n.locale }
			);
			status = canVerify ? 'team.verificationSent' : 'team.loginEmailSent';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
		}
	}
</script>

{#if expiresSoon || canVerify}
	<Alert variant={expiresSoon ? 'warning' : 'info'} class="mx-4 my-3 min-w-0 shrink-0 sm:mx-8">
		<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
			<div class="min-w-0 [overflow-wrap:anywhere]">
				{#if expiresSoon}
					<p data-testid="team-session-expiry" class="tabular-nums">
						{expired ? t('team.sessionExpired') : t('team.sessionExpires', { date: expiryDate })}
					</p>
				{/if}
				{#if canVerify}
					<p>{t('team.verifyRecoveryHint', { email: member.email })}</p>
				{/if}
			</div>
			{#if canVerify || canSignIn}
				<Button
					variant="outline"
					size="sm"
					loading={busy}
					class="min-h-11 sm:min-h-9"
					onclick={sendLink}
				>
					{t(canVerify ? 'team.verifyRecoveryEmail' : 'team.loginAgain')}
				</Button>
			{/if}
		</div>
		{#if status}<p role="status" class="mt-2">{t(status)}</p>{/if}
		{#if error}<p role="alert" class="mt-2">{error}</p>{/if}
	</Alert>
{/if}
