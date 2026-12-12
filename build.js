const esbuild = require('esbuild');
const fs = require('node:fs');

const ui = {
  bundle: true,
  minify: true,
  format: 'iife',
  jsx: 'automatic',
  conditions: ['production'],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.IS_PREACT': '"false"' },
  loader: { '.woff2': 'file' },
  logLevel: 'warning',
};

// The browser version, served from any static host. Kept apart from the desktop app's files.
async function web(fonts) {
  fs.rmSync('out-web', { recursive: true, force: true });
  await esbuild.build({ ...ui, entryPoints: ['src/web.js'], outfile: 'out-web/app.js' });
  for (const f of ['env.js', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(`src/${f}`, `out-web/${f}`);
  // Only the connection service is reachable; boards themselves travel device to device.
  const html = fs
    .readFileSync('src/index.html', 'utf8')
    .replace("worker-src 'self' blob:", "worker-src 'self' blob:; connect-src 'self' data: blob: https://0.peerjs.com wss://0.peerjs.com")
    .replace('<title>', '<link rel="manifest" href="manifest.webmanifest" />\n    <link rel="icon" href="icon.svg" />\n    <link rel="apple-touch-icon" href="icon-192.png" />\n    <title>');
  fs.writeFileSync('out-web/index.html', html);
  fs.cpSync(fonts, 'out-web/fonts', { recursive: true });
}

const node = { bundle: true, platform: 'node', format: 'cjs', logLevel: 'warning' };

fs.rmSync('out', { recursive: true, force: true });
Promise.all([
  esbuild.build({ ...node, entryPoints: ['src/main.js'], outfile: 'out/main.js', external: ['electron'] }),
  esbuild.build({ ...node, entryPoints: ['src/mcp.js'], outfile: 'out/mcp.js' }),
  esbuild.build({ ...ui, entryPoints: ['src/app.jsx'], outfile: 'out/app.js' }),
]).then(() => {
  for (const f of ['index.html', 'env.js', 'preload.js', 'icon.svg']) fs.copyFileSync(`src/${f}`, `out/${f}`);
  const fonts = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts';
  fs.cpSync(fonts, 'out/fonts', { recursive: true });
  return web(fonts);
});
