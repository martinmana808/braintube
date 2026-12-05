// Emits dist/sw.js from src/sw/service-worker.js with the list of built files to
// cache, and a version derived from those (hashed) file names, so every deploy
// that changes the app gets a fresh cache and old ones are cleaned up.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const PRECACHE_MARK = 'const PRECACHE = [];';
const VERSION_MARK = "const VERSION = 'dev';";

export function precacheList(bundleFileNames, publicFiles = []) {
  const built = bundleFileNames.filter((name) => !name.endsWith('.map') && name !== 'index.html' && name !== 'sw.js');
  // The page shell ('/') is cached by the worker itself, see cacheShell().
  return [...publicFiles, ...built.sort().map((name) => `/${name}`)];
}

export function renderServiceWorker(template, urls) {
  if (!template.includes(PRECACHE_MARK) || !template.includes(VERSION_MARK)) {
    throw new Error('service worker template is missing its PRECACHE / VERSION placeholders');
  }
  const version = createHash('sha256').update(urls.join('\n')).digest('hex').slice(0, 12);
  return template
    .replace(PRECACHE_MARK, `const PRECACHE = ${JSON.stringify(urls)};`)
    .replace(VERSION_MARK, `const VERSION = '${version}';`);
}

export function serviceWorker({ template = 'src/sw/service-worker.js', publicFiles = [] } = {}) {
  return {
    name: 'braintube-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const urls = precacheList(Object.keys(bundle), publicFiles);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: renderServiceWorker(readFileSync(template, 'utf8'), urls) });
    },
  };
}
