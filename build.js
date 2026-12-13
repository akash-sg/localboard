const esbuild = require('esbuild');
const fs = require('node:fs');
const notices = require('./notices');

const ui = {
  bundle: true,
  minify: true,
  format: 'iife',
  jsx: 'automatic',
  conditions: ['production'],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.IS_PREACT': '"false"' },
  loader: { '.woff2': 'file' },
  logLevel: 'warning',
  metafile: true,
};

// The browser version, served from any static host. Kept apart from the desktop app's files.
async function web(fonts, desktop) {
  fs.rmSync('out-web', { recursive: true, force: true });
  const site = await esbuild.build({ ...ui, entryPoints: ['src/web.js'], outfile: 'out-web/app.js' });
  // one list for both, shipped with the website and inside the Windows app
  const { text } = notices([...desktop, site.metafile]);
  fs.writeFileSync('out-web/notices.txt', text);
  fs.writeFileSync('out/notices.txt', text);
  for (const f of ['env.js', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(`src/${f}`, `out-web/${f}`);
  // Only the connection service is reachable; boards themselves travel device to device.
  const html = fs
    .readFileSync('src/index.html', 'utf8')
    .replace("worker-src 'self' blob:", "worker-src 'self' blob:; connect-src 'self' data: blob: https://0.peerjs.com wss://0.peerjs.com https://api.web3forms.com; img-src 'self' data: blob: https://akash-sg.goatcounter.com")
    .replace('<title>', '<link rel="manifest" href="manifest.webmanifest" />\n    <link rel="icon" href="icon.svg" />\n    <link rel="apple-touch-icon" href="icon-192.png" />\n    <title>');
  const tags = [
    '<meta name="description" content="Free, open-source collaborative whiteboard. Draw, add sticky notes and share a board by link or code. No account. Works on phone, tablet and PC, even offline. A Microsoft Whiteboard alternative." />',
    '<link rel="canonical" href="https://akash-sg.github.io/localboard/" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:title" content="Localboard – free online whiteboard with no sign-up" />',
    '<meta property="og:description" content="Free, open-source collaborative whiteboard. Draw, add sticky notes and share a board by link or code. No account. Works on phone, tablet and PC, even offline. A Microsoft Whiteboard alternative." />',
    '<meta property="og:url" content="https://akash-sg.github.io/localboard/" />',
    '<meta property="og:image" content="https://akash-sg.github.io/localboard/preview.png" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  fs.writeFileSync('out-web/index.html', html.replace('<title>Localboard</title>', `${tags.join('\n    ')}\n    <title>Localboard – free online whiteboard with no sign-up</title>`));
  fs.copyFileSync('docs/board.png', 'out-web/preview.png');
  fs.writeFileSync('out-web/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://akash-sg.github.io/localboard/</loc></url></urlset>');
  fs.cpSync(fonts, 'out-web/fonts', { recursive: true });
}

const node = { bundle: true, platform: 'node', format: 'cjs', logLevel: 'warning', metafile: true };

fs.rmSync('out', { recursive: true, force: true });
Promise.all([
  esbuild.build({ ...node, entryPoints: ['src/main.js'], outfile: 'out/main.js', external: ['electron'] }),
  esbuild.build({ ...node, entryPoints: ['src/mcp.js'], outfile: 'out/mcp.js' }),
  esbuild.build({ ...ui, entryPoints: ['src/app.jsx'], outfile: 'out/app.js' }),
]).then((built) => {
  for (const f of ['index.html', 'env.js', 'preload.js', 'icon.svg']) fs.copyFileSync(`src/${f}`, `out/${f}`);
  const fonts = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts';
  fs.cpSync(fonts, 'out/fonts', { recursive: true });
  return web(fonts, built.map((b) => b.metafile));
});
