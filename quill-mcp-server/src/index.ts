import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { LocalAdapter } from './local-adapter.ts';
import { RemoteAdapter } from './remote-adapter.ts';
import { registerIssueTools } from './tools/issues.ts';
import { registerProjectTools } from './tools/project.ts';
import { createWorkspace } from './workspace.ts';

async function main() {
	const { QUILL_REMOTE_URL, QUILL_REMOTE_BRANCH, QUILL_REMOTE_PAT, QUILL_REMOTE_READ_ONLY } =
		process.env;
	if (QUILL_REMOTE_URL && process.argv[2])
		throw new Error('Choose either a local workspace argument or QUILL_REMOTE_URL.');
	if (!QUILL_REMOTE_URL && (QUILL_REMOTE_BRANCH || QUILL_REMOTE_PAT || QUILL_REMOTE_READ_ONLY))
		throw new Error('Remote settings require QUILL_REMOTE_URL.');
	if (QUILL_REMOTE_URL && !QUILL_REMOTE_PAT)
		throw new Error('QUILL_REMOTE_PAT is required for remote projects.');
	const adapter =
		QUILL_REMOTE_URL && QUILL_REMOTE_PAT
			? await RemoteAdapter.open({
					url: QUILL_REMOTE_URL,
					branch: QUILL_REMOTE_BRANCH ?? 'quill-md',
					pat: QUILL_REMOTE_PAT,
					readOnly: QUILL_REMOTE_READ_ONLY === '1'
				})
			: await LocalAdapter.open(process.argv[2] ?? process.cwd());
	const workspace = createWorkspace(adapter);
	const server = new McpServer({ name: 'quill-mcp-server', version: '1.0.0' });
	registerProjectTools(server, workspace);
	registerIssueTools(server, workspace);
	await server.connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : 'Could not start Quill MCP.');
	process.exitCode = 1;
});
