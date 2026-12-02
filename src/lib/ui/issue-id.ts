export function compactIssueId(id: string): string {
	return id.length > 10 ? id.slice(0, 8) + '…' : id;
}
