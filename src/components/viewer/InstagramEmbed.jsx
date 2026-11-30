import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Instagram } from 'lucide-react';

let scriptPromise = null;

function loadInstagramScript() {
  if (window.instgrm) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://www.instagram.com/embed.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error('Instagram embed script failed to load'));
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

const escapeAttr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Official Instagram embed (blockquote + embed.js). The script swaps the
 * blockquote for an iframe, so React never owns that subtree: we write it by
 * hand into a container ref. The link stays as the fallback.
 */
export function InstagramEmbed({ url }) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    node.innerHTML = `<blockquote class="instagram-media" data-instgrm-permalink="${escapeAttr(url)}" data-instgrm-version="14" style="background:#fff;border:0;border-radius:16px;box-shadow:none;margin:0;max-width:540px;width:100%;"><a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">View this post on Instagram</a></blockquote>`;
    let cancelled = false;
    loadInstagramScript()
      .then(() => {
        if (!cancelled) window.instgrm?.Embeds?.process();
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      node.innerHTML = '';
    };
  }, [url]);

  return (
    <div className="mx-auto flex w-full max-w-[540px] flex-col items-center">
      <div ref={ref} className="w-full overflow-hidden rounded-2xl" />
      {failed && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full flex-col items-center gap-3 rounded-2xl bg-linear-to-br from-amber-50 via-pink-50 to-violet-100 px-6 py-16 text-center"
        >
          <Instagram className="size-8 text-pink-500" />
          <span className="text-sm font-medium text-zinc-700">This post can't be embedded here.</span>
          <span className="inline-flex items-center gap-1 text-[13px] font-medium text-pink-600">
            Open on Instagram <ArrowUpRight className="size-3.5" />
          </span>
        </a>
      )}
    </div>
  );
}
