import { useState } from 'react';
import { cn } from '../../lib/cn';

const TONES = [
  'bg-rose-100 text-rose-700',
  'bg-amber-100 text-amber-800',
  'bg-emerald-100 text-emerald-700',
  'bg-sky-100 text-sky-700',
  'bg-violet-100 text-violet-700',
  'bg-orange-100 text-orange-700',
  'bg-teal-100 text-teal-700',
  'bg-indigo-100 text-indigo-700',
];

function hash(text = '') {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

function initials(name = '') {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

/** Round avatar with an initials fallback when there is no image (or it fails). */
export function Avatar({ src, name, size = 28, className, ring = false }) {
  const [failed, setFailed] = useState(null);
  const showImage = src && failed !== src;
  const style = { width: size, height: size };
  return showImage ? (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(src)}
      style={style}
      className={cn('shrink-0 rounded-full bg-zinc-100 object-cover', ring && 'ring-2 ring-white', className)}
    />
  ) : (
    <span
      style={{ ...style, fontSize: Math.max(9, Math.round(size * 0.38)) }}
      className={cn('inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold', TONES[hash(name) % TONES.length], ring && 'ring-2 ring-white', className)}
    >
      {initials(name)}
    </span>
  );
}
