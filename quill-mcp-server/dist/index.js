#!/usr/bin/env node
import('./server.mjs').catch((error) => {
	console.error(error?.code === 'ERR_MODULE_NOT_FOUND' ? 'Build the Quill MCP server and install its dependencies before starting it.' : error.message);
	process.exitCode = 1;
});
