const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(id: string): boolean {
	return UUID_RE.test(id);
}

/**
 * Map internal issue IDs to human-friendly basic IDs for UI views.
 * Existing non-UUID IDs (`1`, `42`, `HU-01`) stay verbatim; UUIDs get
 * deterministic sequential numbers (`1`, `2`, ...) avoiding existing numbers.
 */
export function buildBasicIdMap(
	issues: Iterable<{
		readonly issue: {
			readonly id: string;
			readonly fields?: { readonly creationDate?: string };
		};
	}>
): Map<string, string> {
	const items = Array.from(issues);
	const used = new Set<string>();
	const map = new Map<string, string>();
	const uuidItems: typeof items = [];

	for (const item of items) {
		const id = item.issue.id;
		if (isUuid(id)) {
			uuidItems.push(item);
		} else {
			map.set(id, id);
			used.add(id);
			if (/^\d+$/.test(id)) used.add(String(Number(id)));
		}
	}

	uuidItems.sort((a, b) => {
		const da = a.issue.fields?.creationDate ?? '';
		const db = b.issue.fields?.creationDate ?? '';
		return da.localeCompare(db) || a.issue.id.localeCompare(b.issue.id);
	});

	let seq = 1;
	for (const item of uuidItems) {
		while (used.has(String(seq))) seq++;
		map.set(item.issue.id, String(seq));
		used.add(String(seq));
		seq++;
	}

	return map;
}

/**
 * Format an issue's basic UI ID without ever exposing a raw UUID.
 */
export function formatBasicIssueId(
	id: string,
	basicIdMap?: ReadonlyMap<string, string>,
	padded = false
): string {
	const basic = basicIdMap?.get(id) ?? (isUuid(id) ? '' : id);
	if (!basic) return '';
	return padded && /^\d+$/.test(basic) ? basic.padStart(4, '0') : basic;
}

export function compactIssueId(id: string, basicIdMap?: ReadonlyMap<string, string>): string {
	return formatBasicIssueId(id, basicIdMap, false);
}

/** Order rows by the ID shown in the workspace, including generated numeric IDs. */
export function sortByBasicIssueId<T extends { issue: { id: string } }>(
	items: Iterable<T>,
	basicIds: ReadonlyMap<string, string>
): T[] {
	const collator = new Intl.Collator(undefined, { numeric: true });
	return Array.from(items).sort((a, b) =>
		collator.compare(
			formatBasicIssueId(a.issue.id, basicIds),
			formatBasicIssueId(b.issue.id, basicIds)
		)
	);
}
