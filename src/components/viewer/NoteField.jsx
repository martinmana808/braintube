import { useEffect, useRef, useState } from 'react';
import { Check, StickyNote } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Auto-saving note. Saves 700 ms after you stop typing, and on blur. */
export function NoteField({ value, onSave, placeholder = 'Add a note…' }) {
  const [draft, setDraft] = useState(value || '');
  const [status, setStatus] = useState('idle'); // idle | dirty | saved
  const timer = useRef(null);
  const latest = useRef({ draft: value || '', saved: value || '' });

  const flush = () => {
    clearTimeout(timer.current);
    if (latest.current.draft !== latest.current.saved) {
      latest.current.saved = latest.current.draft;
      onSave(latest.current.draft);
      setStatus('saved');
    }
  };

  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rounded-xl bg-amber-50/60 ring-1 ring-inset ring-amber-900/10 transition-shadow focus-within:ring-amber-500/50">
      <div className="flex items-center gap-1.5 px-3 pt-2.5 text-xs font-medium text-amber-900/70">
        <StickyNote className="size-3.5" />
        Notes
        <span className={cn('ml-auto flex items-center gap-1 text-[11px] font-normal text-amber-900/50 transition-opacity', status === 'saved' ? 'opacity-100' : 'opacity-0')}>
          <Check className="size-3" /> Saved
        </span>
      </div>
      <textarea
        value={draft}
        placeholder={placeholder}
        rows={3}
        onChange={(e) => {
          setDraft(e.target.value);
          latest.current.draft = e.target.value;
          setStatus('dirty');
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, 700);
        }}
        onBlur={flush}
        className="block w-full resize-y bg-transparent px-3 pb-3 pt-1.5 text-[13.5px] leading-relaxed text-zinc-800 outline-none placeholder:text-amber-900/35"
      />
    </div>
  );
}
