const esbuild = require('esbuild');
const fs = require('node:fs');

const node = { bundle: true, platform: 'node', format: 'cjs', logLevel: 'warning' };

fs.rmSync('out', { recursive: true, force: true });
Promise.all([
  esbuild.build({ ...node, entryPoints: ['src/main.js'], outfile: 'out/main.js', external: ['electron'] }),
  esbuild.build({ ...node, entryPoints: ['src/mcp.js'], outfile: 'out/mcp.js' }),
  esbuild.build({
    entryPoints: ['src/app.jsx'],
    outfile: 'out/app.js',
    bundle: true,
    minify: true,
    format: 'iife',
    jsx: 'automatic',
    conditions: ['production'],
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.IS_PREACT': '"false"' },
    loader: { '.woff2': 'file' },
    logLevel: 'warning',
  }),
]).then(() => {
  for (const f of ['index.html', 'env.js', 'preload.js']) fs.copyFileSync(`src/${f}`, `out/${f}`);
  fs.cpSync('node_modules/@excalidraw/excalidraw/dist/prod/fonts', 'out/fonts', { recursive: true });
});
