<script lang="ts">
	import Laptop from '@lucide/svelte/icons/laptop';
	import Copy from '@lucide/svelte/icons/copy';
	import Check from '@lucide/svelte/icons/check';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import X from '@lucide/svelte/icons/x';
	import { Alert, Badge, Button, Modal } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { teamRequest, type TeamMember } from '$lib/adapters/team';

	let {
		open = $bindable(false),
		member,
		onclose
	}: {
		open: boolean;
		member: TeamMember;
		onclose?: () => void;
	} = $props();

	let code = $state('');
	let link = $state('');
	let busy = $state(false);
	let error = $state('');
	let copiedCode = $state(false);
	let copiedLink = $state(false);

	async function generate() {
		if (busy) return;
		busy = true;
		error = '';
		copiedCode = false;
		copiedLink = false;
		try {
			const res = await teamRequest<{ key: string }>(member.project + '/link-device', {});
			code = res.key;
			link = location.origin + '/#team-invite=' + res.key;
		} catch (cause) {
			code = '';
			link = '';
			error = cause instanceof Error ? cause.message : t('team.failed');
		} finally {
			busy = false;
		}
	}

	async function copyText(value: string, kind: 'code' | 'link') {
		if (!value || typeof navigator === 'undefined' || !navigator.clipboard) return;
		try {
			await navigator.clipboard.writeText(value);
			if (kind === 'code') {
				copiedCode = true;
				setTimeout(() => {
					copiedCode = false;
				}, 2000);
			} else {
				copiedLink = true;
				setTimeout(() => {
					copiedLink = false;
				}, 2000);
			}
		} catch {
			// Readonly input remains selectable if Clipboard API is blocked
		}
	}

	function handleClose() {
		code = '';
		link = '';
		error = '';
		open = false;
		onclose?.();
	}

	$effect(() => {
		if (open && !code && !busy && !error) {
			void generate();
		}
	});
</script>

<Modal {open} onclose={handleClose} class="max-w-lg">
	<div class="flex flex-col gap-5" data-testid="team-link-device-modal">
		<div class="flex items-start justify-between gap-4 border-b border-border pb-4">
			<div class="flex items-start gap-3">
				<div class="rounded-lg bg-primary/10 p-2 text-primary">
					<Laptop class="h-5 w-5" aria-hidden="true" />
				</div>
				<div class="min-w-0">
					<h2 class="text-lg font-semibold text-foreground">{t('team.linkDeviceTitle')}</h2>
					<p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
						{t('team.linkDeviceSubtitle')}
					</p>
				</div>
			</div>
			<button
				type="button"
				aria-label={t('common.close')}
				onclick={handleClose}
				class="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</button>
		</div>

		<div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
			<Badge variant="ghost" size="sm">
				{t('team.linkDeviceIdentity', { email: member.email, role: t('team.' + member.role) })}
			</Badge>
		</div>

		{#if error}
			<Alert variant="error">{error}</Alert>
		{:else if code}
			<div class="flex flex-col gap-3.5 rounded-lg border border-primary/40 bg-primary/5 p-4">
				<div>
					<label for="team-device-code" class="block text-xs font-medium text-foreground">
						{t('team.linkDeviceCodeLabel')}
					</label>
					<div class="mt-1.5 flex items-center gap-2">
						<input
							id="team-device-code"
							class="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 font-mono text-sm font-semibold tracking-wider text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
							readonly
							value={code}
							onfocus={(e) => e.currentTarget.select()}
						/>
						<Button
							type="button"
							variant="primary"
							size="sm"
							class="h-10 shrink-0 cursor-pointer gap-1.5 !rounded-md"
							onclick={() => copyText(code, 'code')}
						>
							{#if copiedCode}
								<Check class="h-3.5 w-3.5" aria-hidden="true" />
								<span>{t('team.copied')}</span>
							{:else}
								<Copy class="h-3.5 w-3.5" aria-hidden="true" />
								<span>{t('team.copyCode')}</span>
							{/if}
						</Button>
					</div>
				</div>

				<div class="border-t border-border/60 pt-3">
					<label for="team-device-link" class="block text-xs font-medium text-muted-foreground">
						{t('team.linkDeviceLinkLabel')}
					</label>
					<div class="mt-1.5 flex items-center gap-2">
						<input
							id="team-device-link"
							class="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
							readonly
							value={link}
							onfocus={(e) => e.currentTarget.select()}
						/>
						<Button
							type="button"
							variant="outline"
							size="sm"
							class="h-9 shrink-0 cursor-pointer gap-1.5 !rounded-md"
							onclick={() => copyText(link, 'link')}
						>
							{#if copiedLink}
								<Check class="h-3.5 w-3.5 text-success" aria-hidden="true" />
								<span>{t('team.copied')}</span>
							{:else}
								<Copy class="h-3.5 w-3.5" aria-hidden="true" />
								<span>{t('team.copyLink')}</span>
							{/if}
						</Button>
					</div>
				</div>
			</div>
		{:else}
			<p class="py-4 text-center text-sm text-muted-foreground">{t('common.loading')}</p>
		{/if}

		<div class="flex items-center justify-between gap-2 border-t border-border pt-4">
			<Button
				type="button"
				variant="outline"
				size="sm"
				loading={busy}
				class="cursor-pointer gap-1.5 !rounded-md"
				onclick={generate}
			>
				<RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
				<span>{t('team.linkDeviceRegenerate')}</span>
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				class="cursor-pointer !rounded-md"
				onclick={handleClose}
			>
				{t('common.close')}
			</Button>
		</div>
	</div>
</Modal>
