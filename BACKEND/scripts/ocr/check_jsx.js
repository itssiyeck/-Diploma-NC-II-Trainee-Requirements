const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync('FRONTEND/index.html', 'utf8');
const start = html.indexOf('<script type="text/babel">');
const end = html.indexOf('</script>', start);
if (start < 0 || end < 0) { console.log('no babel script'); process.exit(1); }
const code = html.slice(start + '<script type="text/babel">'.length, end);
const ctx = { window: {}, self: {}, console };
ctx.window = ctx; ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('FRONTEND/vendor/babel.min.js', 'utf8'), ctx);
const B = ctx.Babel || ctx.window.Babel;
if (!B) { console.log('Babel not exposed'); process.exit(1); }
try {
  const out = B.transform(code, { presets: ['react'], filename: 'index.jsx' });
  console.log('JSX OK, output bytes', out.code.length);
} catch (e) {
  console.log('JSX ERROR:', e.message);
  console.log((e.stack || '').split('\n').slice(0, 8).join('\n'));
  process.exit(1);
}
