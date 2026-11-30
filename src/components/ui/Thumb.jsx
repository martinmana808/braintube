import { useState } from 'react';
import { faviconFor, hostname } from '../../lib/format';
import { cn } from '../../lib/cn';
import { SOURCES } from './sources';

const GRADIENTS = {
  web: 'from-sky-50 via-white to-indigo-50',
  instagram: 'from-amber-50 via-pink-50 to-violet-100',
  youtube: 'from-red-50 via-white to-zinc-100',
};

/**
 * Image with a designed placeholder: soft gradient + favicon or source icon.
 * Used for saved links that have no og:image.
 */
export function Thumb({ src, url, kind = 'web', alt = '', className, imgClassName, large = false }) {
  const [failed, setFailed] = useState(null);
  const showImage = src && failed !== src;
  if (showImage) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(src)}
        className={cn('size-full object-cover', imgClassName, className)}
      />
    );
  }
  const Icon = (SOURCES[kind] || SOURCES.web).icon;
  const favicon = kind === 'web' ? faviconFor(url) : null;
  return (
    <div className={cn('relative flex size-full items-center justify-center overflow-hidden bg-linear-to-br', GRADIENTS[kind] || GRADIENTS.web, className)}>
      <div
        className={cn(
          'flex items-center justify-center rounded-xl bg-white shadow-[0_1px_2px_rgb(24_24_27/0.06),0_0_0_1px_rgb(24_24_27/0.05)]',
          large ? 'size-16 rounded-2xl' : 'size-9',
        )}
      >
        {favicon ? (
          <FaviconImg src={favicon} className={large ? 'size-8' : 'size-[18px]'} fallback={<Icon className={cn('text-zinc-400', large ? 'size-7' : 'size-4')} />} />
        ) : (
          <Icon className={cn(kind === 'instagram' ? 'text-pink-500' : 'text-zinc-400', large ? 'size-7' : 'size-4')} />
        )}
      </div>
      {large && url && <span className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs font-medium text-zinc-400">{hostname(url)}</span>}
    </div>
  );
}

function FaviconImg({ src, className, fallback }) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback;
  return <img src={src} alt="" className={className} onError={() => setFailed(true)} referrerPolicy="no-referrer" />;
}
