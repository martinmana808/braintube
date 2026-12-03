import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { precacheList, renderServiceWorker } from '../scripts/vite-plugin-service-worker.js';

const template = readFileSync(new URL('../src/sw/service-worker.js', import.meta.url), 'utf8');

describe('service worker build plugin', () => {
  it('caches the shell, public files and every built file, but not maps or itself', () => {
    const urls = precacheList(['index.html', 'assets/index-abc.js', 'assets/index-abc.js.map', 'assets/Viewer-x.js', 'sw.js'], ['/braintube.svg']);
    expect(urls).toEqual(['/index.html', '/braintube.svg', '/assets/Viewer-x.js', '/assets/index-abc.js']);
  });

  it('injects the list and a version that changes when the files change', () => {
    const a = renderServiceWorker(template, ['/index.html', '/assets/index-a.js']);
    const b = renderServiceWorker(template, ['/index.html', '/assets/index-b.js']);
    expect(a).toContain('const PRECACHE = ["/index.html","/assets/index-a.js"];');
    expect(a).not.toContain("const VERSION = 'dev';");
    const version = (code) => /const VERSION = '([0-9a-f]+)'/.exec(code)[1];
    expect(version(a)).not.toBe(version(b));
    expect(version(a)).toBe(version(renderServiceWorker(template, ['/index.html', '/assets/index-a.js'])));
  });

  it('fails the build if the template loses its placeholders', () => {
    expect(() => renderServiceWorker('self.addEventListener("fetch", () => {});', [])).toThrow(/placeholders/);
  });
});
