import { fileURLToPath } from 'node:url';
import { build } from 'vite';

await build({
	configFile: false,
	root: fileURLToPath(new URL('.', import.meta.url)),
	resolve: { alias: { $lib: fileURLToPath(new URL('../src/lib', import.meta.url)) } },
	ssr: { noExternal: ['js-yaml'] },
	build: {
		ssr: 'src/index.ts',
		outDir: 'dist',
		emptyOutDir: false,
		target: 'node22',
		rolldownOptions: { output: { entryFileNames: 'server.mjs' } }
	}
});
