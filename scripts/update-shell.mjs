import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const assets = [
  'index.html', 'styles.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'js/app.js', 'js/finance.js', 'js/storage.js', 'js/ui.js', 'js/views.js', 'js/dashboard.js', 'js/reports.js', 'js/statement.js', 'js/tools.js',
  'js/cycle.js', 'js/review.js', 'js/payments.js', 'js/checks.js', 'js/events.js', 'js/insights.js', 'js/backup.js', 'v4.css',
];
const lines = await Promise.all(assets.map(async asset => {
  const sha = createHash('sha256').update(await readFile(new URL(asset, root))).digest('base64');
  return `  './${asset}': 'sha256-${sha}',`;
}));
const revision = createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
const worker = new URL('sw.js', root);
const before = await readFile(worker, 'utf8');
const after = before.replace(/\/\/ BEGIN GENERATED SHELL[\s\S]+?\/\/ END GENERATED SHELL/,
  `// BEGIN GENERATED SHELL\nconst REVISION = '${revision}';\nconst FILES = {\n${lines.join('\n')}\n};\n// END GENERATED SHELL`);
if (process.argv.includes('--check')) {
  if (before !== after || !before.includes(`const REVISION = '${revision}';`)) {
    throw Error('Run npm run shell after editing app shell assets.');
  }
} else {
  await writeFile(worker, after);
}
