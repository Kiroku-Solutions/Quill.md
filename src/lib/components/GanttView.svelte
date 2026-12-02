<!--
	GanttView.svelte renders dated issues as bars and keeps an accessible schedule table.
	Date positions use UTC. The viewport and range set the scale and the spacing of axis labels.
-->
<script lang="ts">
	import { getStores, brandIssueId, type IssueId } from '$lib/state';
	import { EmptyState } from '$lib/ui';
	import { t } from '$lib/ui/strings';
	import { i18n } from '$lib/ui/i18n/store.svelte';
	import { fallbackColor } from '$lib/ui/colors';
	import { findIssueStatus, matchesIssueViewFilter } from '$lib/services/issue-view-filter';
	import type { LoadedIssue, Issue } from '$lib/types';

	const { issues, filter, config, editor } = getStores();
	const DAY = 86_400_000;
	const LEFT = 2;
	const BAR_H = 36;
	const ROW_GAP = 8;
	const MIN_WIDTH = 640;
	let viewport = $state(0);
	const chartId = $props.id();
	const svgWidth = $derived(Math.max(MIN_WIDTH, viewport));
	const statuses = $derived(config.config?.statuses);

	const data = $derived.by(() => {
		const all = Array.from(issues.byId.values());
		const mode = filter.filter.groupBy;
		const parents =
			mode === 'sprint' || mode === 'epic'
				? all.filter(({ issue }) => issue.fields.issueType === mode)
				: [];
		const grouping = config.config?.gantt?.group_by ?? 'issue_type';
		function groupFor(issue: Issue) {
			if (mode === 'sprint' || mode === 'epic') {
				const parent = parents.find(
					({ issue: p }) =>
						(mode === 'sprint' && issue.fields.sprintId === p.id) ||
						issue.fields.relations.some((r) => r.id === p.id) ||
						p.fields.relations.some((r) => r.id === issue.id)
				);
				return parent?.issue.fields.title ?? t('formFields.assigneePlaceholder');
			}
			if (grouping === 'none') return '';
			const field = grouping.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
			const value = Object.hasOwn(issue.fields, field)
				? issue.fields[field as keyof Issue['fields']]
				: issue.customFields?.[grouping];
			return String(value ?? t('formFields.assigneePlaceholder'));
		}
		type Scheduled = { issue: Issue; start: number; end: number };
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local accumulator rebuilt from the issue stores.
		const groups = new Map<string, Scheduled[]>();
		const undated: LoadedIssue[] = [];
		let first = Infinity;
		let last = -Infinity;
		for (const row of all) {
			if (!matchesIssueViewFilter(row, filter.filter, statuses)) continue;
			const { issue } = row;
			const start = Date.parse(issue.fields.startDate ?? '') / DAY;
			const endDate = Date.parse(issue.fields.endDate ?? '') / DAY;
			const duration = issue.fields.duration ?? 0;
			const end = Number.isFinite(endDate) ? endDate : duration > 0 ? start + duration : NaN;
			if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
				undated.push(row);
				continue;
			}
			first = Math.min(first, start);
			last = Math.max(last, end);
			const group = groupFor(issue);
			if (!groups.has(group)) groups.set(group, []);
			groups.get(group)!.push({ issue, start, end });
		}
		for (const items of groups.values())
			items.sort((a, b) => a.issue.id.localeCompare(b.issue.id, undefined, { numeric: true }));
		return { groups, undated, first, last: Math.max(first + 1, last) };
	});

	const undated = $derived(data.undated);
	const span = $derived(data.last - data.first);
	const rightInset = $derived(span > 300 ? 100 : 74);
	function xFor(day: number) {
		return LEFT + ((day - data.first) / span) * (svgWidth - LEFT - rightInset);
	}
	const layout = $derived.by(() => {
		let y = 38;
		const headings = [];
		const bars = [];

		for (const [group, items] of data.groups) {
			if (group) {
				headings.push({ group, y: y + 12 });
				y += 24;
			}
			for (const { issue, start, end } of items) {
				const f = issue.fields;
				const x = xFor(start);
				const w = Math.max(4, xFor(end) - x);
				const short = w < 96;
				const roomLeft = x - LEFT - 8;
				const roomRight = svgWidth - x - w - 8;
				const leftLabel = short && roomRight < 150 && roomLeft > roomRight;
				const labelWidth = short ? (leftLabel ? roomLeft : roomRight) : w - 20;
				const labelX = short ? (leftLabel ? LEFT : x + w + 8) : x + 10;
				const id = brandIssueId(issue.id);
				const compactId = issue.id.length > 10 ? issue.id.slice(0, 6) + t('gantt.truncation') : id;
				const status = findIssueStatus(statuses, f.status);
				bars.push({
					id,
					x,
					y,
					w,
					h: BAR_H,
					relations: f.relations,
					labelX,
					labelWidth,
					leftLabel,
					compactId,
					group,
					title: f.title,
					status: status?.name ?? f.status,
					type: f.issueType,
					startDate: f.startDate,
					endDate: f.endDate,
					duration: f.duration,
					color: status?.color ?? fallbackColor(f.status)
				});

				y += BAR_H + ROW_GAP;
			}
			y += 8;
		}
		return { bars, headings, height: y + 4 };
	});
	const bars = $derived(layout.bars);

	const svgHeight = $derived(layout.height);
	const indexed = $derived(new Map(bars.map((b) => [b.id, b])));

	const arrows = $derived<readonly { d: string }[]>(
		bars.flatMap((from) =>
			from.relations
				.filter((rel) => rel.type === 'blocks' || rel.type === 'depends_on')
				.flatMap((rel) => {
					const to = indexed.get(brandIssueId(rel.id));
					if (!to) return [];
					const x1 = from.x + from.w;
					const y1 = from.y + from.h / 2;
					const x2 = to.x;
					const y2 = to.y + to.h / 2;
					const cx = Math.max(x1 + 16, (x1 + x2) / 2);
					return [{ d: `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}` }];
				})
		)
	);

	const axisTicks = $derived.by(() => {
		if (!bars.length) return [];
		const tickIntervals = Math.max(2, Math.floor((svgWidth - LEFT - rightInset) / 245));
		const minimum = span / tickIntervals;
		const step =
			[1, 2, 3, 5, 7, 14, 30, 60, 90, 180, 365].find((s) => s >= minimum) ??
			Math.ceil(minimum / 365) * 365;
		const format = new Intl.DateTimeFormat(i18n.locale, {
			day: 'numeric',
			month: 'short',
			year: span > 300 ? '2-digit' : undefined,
			timeZone: 'UTC'
		});
		const ticks = [];
		for (let day = data.first; day <= data.last; day += step)
			ticks.push({ x: xFor(day), label: format.format(day * DAY) });
		return ticks;
	});
	function open(id: IssueId) {
		editor.open(id);
	}
</script>

<div class="max-w-full min-w-0 space-y-4 px-4 py-4 sm:px-6 lg:px-10">
	{#if !bars.length}
		<EmptyState
			title={t(undated.length ? 'gantt.emptyTitle' : 'gantt.fallbackEmpty')}
			body={t('gantt.emptyBody')}
		/>
	{:else}
		<div class="chart-scroll" bind:clientWidth={viewport}>
			<svg
				aria-roledescription={t('gantt.roleDescription')}
				aria-label={t('gantt.ariaLabel')}
				width={svgWidth}
				height={svgHeight}
			>
				<defs>
					<marker
						id={chartId + '-arrow'}
						viewBox="0 0 10 10"
						refX="9"
						refY="5"
						markerWidth="6"
						markerHeight="6"
						orient="auto"
					>
						<path d="M0 0 L10 5 L0 10 z" fill="var(--muted-foreground)" />
					</marker>
				</defs>
				{#each axisTicks as tick (tick.x)}
					<line class="grid-line" x1={tick.x} x2={tick.x} y1="34" y2={svgHeight - 4} />
					<text x={tick.x} y="22" class="tick">{tick.label}</text>
				{/each}
				<g
					class="pointer-events-none"
					fill="none"
					stroke="var(--muted-foreground)"
					stroke-width="1"
					marker-end={'url(#' + chartId + '-arrow)'}
				>
					{#each arrows as arrow, i (i)}<path d={arrow.d} />{/each}
				</g>
				{#each layout.headings as h (h.group)}
					<text x={LEFT} y={h.y} class="group-heading">{h.group}</text>
				{/each}
				{#each bars as bar (bar.id)}
					<g
						class="item"
						style:--bar-color={bar.color}
						role="button"
						tabindex="0"
						aria-label={t('gantt.barAria', { id: bar.id, title: bar.title })}
						aria-describedby={chartId + '-bar-' + bar.id}
						onclick={() => open(bar.id)}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								open(bar.id);
							}
						}}
					>
						<title>#{bar.id} · {bar.title} · {bar.status}</title>
						<rect x={bar.x} y={bar.y} width={bar.w} height={bar.h} rx="9" />
						<foreignObject x={bar.labelX} y={bar.y} width={bar.labelWidth} height={bar.h}>
							<div class="bar-label" class:align-end={bar.leftLabel} aria-hidden="true">
								{#if bar.labelWidth >= (String(bar.compactId).length > 4 ? 176 : 120)}
									<span class="number">#{bar.compactId}</span>
								{/if}
								<span class="bar-title">{bar.title}</span>
							</div>
						</foreignObject>
					</g>
				{/each}
			</svg>
		</div>
		<div class="sr-only" data-testid="gantt-bar-descriptions">
			{#each bars as bar (bar.id)}
				<span id={chartId + '-bar-' + bar.id}>
					{t('gantt.barDescription', {
						status: bar.status,
						type: bar.type,
						group: bar.group,
						start: bar.startDate ?? '?',
						end: bar.endDate ?? '',
						duration: bar.duration ?? 0
					})}
				</span>
			{/each}
		</div>
	{/if}

	<details class="border-t border-border py-3 text-sm">
		<summary
			class="w-fit cursor-pointer rounded-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary"
			>{t('gantt.fallbackSummary')}</summary
		>
		<div class="mt-4 overflow-x-auto rounded-lg border border-border bg-background shadow-sm">
			<table class="w-full text-left text-sm whitespace-nowrap">
				<thead
					class="border-b border-border bg-surface text-[11px] font-bold tracking-widest text-muted-foreground uppercase"
				>
					<tr>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.id')}</th>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.title')}</th>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.type')}</th>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.status')}</th>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.group')}</th>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.start')}</th>
						<th class="px-4 py-3">{t('gantt.fallbackHeaders.endOrDuration')}</th>
					</tr>
				</thead>
				<tbody class="divide-hairline divide-y">
					{#each bars as bar (bar.id)}
						<tr class="text-foreground transition-colors hover:bg-surface">
							<td class="px-4 py-3 font-mono text-xs text-muted-foreground"
								>{bar.id.toString().padStart(4, '0')}</td
							>
							<td class="px-4 py-3"
								><button
									type="button"
									class="cursor-pointer text-left font-semibold hover:underline"
									onclick={() => open(bar.id)}>{bar.title}</button
								></td
							>
							<td class="px-4 py-3">{bar.type}</td>
							<td class="px-4 py-3">{bar.status}</td>
							<td class="px-4 py-3">{bar.group}</td>
							<td class="px-4 py-3">{bar.startDate ?? '—'}</td>
							<td class="px-4 py-3"
								>{bar.endDate ??
									(bar.duration ? t('gantt.duration', { n: bar.duration }) : '—')}</td
							>
						</tr>
					{/each}
					{#each undated as li (li.issue.id)}
						<tr class="text-muted-foreground transition-colors hover:bg-surface">
							<td class="px-4 py-3 font-mono text-xs">{li.issue.id.toString().padStart(4, '0')}</td>
							<td class="px-4 py-3"
								><button
									type="button"
									class="cursor-pointer text-left font-semibold hover:underline"
									onclick={() => open(brandIssueId(li.issue.id))}>{li.issue.fields.title}</button
								></td
							>
							<td class="px-4 py-3">{li.issue.fields.issueType}</td>
							<td class="px-4 py-3">{li.issue.fields.status}</td>
							<td colspan="2" class="px-4 py-3 italic">{t('gantt.fallbackNotScheduled')}</td>
							<td class="px-4 py-3">—</td>
						</tr>
					{/each}
					{#if bars.length === 0 && undated.length === 0}
						<tr>
							<td colspan="7" class="py-12 text-center font-medium text-muted-foreground italic"
								>{t('gantt.fallbackEmpty')}</td
							>
						</tr>
					{/if}
				</tbody>
			</table>
		</div>
	</details>
</div>

<style>
	.chart-scroll {
		width: 100%;
		min-width: 0;
		overflow-x: auto;
		overscroll-behavior-x: contain;
	}
	.chart-scroll > svg {
		display: block;
		max-width: none;
	}
	.tick,
	.number {
		font-family: var(--font-mono);
		font-weight: 500;
	}
	.tick {
		fill: var(--muted-foreground);
		font-size: 15px;
	}
	.grid-line {
		stroke: var(--border);
		stroke-width: 1;
	}
	.group-heading {
		font-size: 12px;
		font-weight: 650;
		fill: var(--muted-foreground);
	}
	.item {
		cursor: pointer;
	}
	.item > rect {
		fill: color-mix(in srgb, var(--bar-color) 27%, var(--background));
	}
	.bar-label {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		height: 100%;
		color: var(--foreground);
		font-size: 0.9375rem;
		font-weight: 600;
	}
	.bar-label.align-end {
		justify-content: flex-end;
	}
	.number {
		flex: none;
		color: var(--muted-foreground);
		font-size: 0.8125rem;
	}
	.bar-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.item:focus-visible > rect,
	.item:hover > rect {
		stroke: var(--foreground);
		stroke-width: 2;
	}
</style>
