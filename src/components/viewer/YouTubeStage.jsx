import { useEffect, useRef, useState } from 'react';
import YouTube from 'react-youtube';
import { parseDuration } from '../../lib/format';

const progressKey = (videoId) => `progress_${videoId}`;

function savedStart(videoId, duration) {
  const seconds = Number.parseFloat(localStorage.getItem(progressKey(videoId)) || '0');
  const total = parseDuration(duration);
  if (seconds < 5) return 0;
  if (total && seconds > total - 10) return 0;
  return Math.floor(seconds);
}

/** YouTube player that resumes where you left off and reports when it ends. */
export function YouTubeStage({ entry, onEnded }) {
  const playerRef = useRef(null);
  const [start] = useState(() => savedStart(entry.videoId, entry.duration));

  useEffect(() => {
    const videoId = entry.videoId;
    const persist = () => {
      try {
        const time = playerRef.current?.getCurrentTime?.();
        if (typeof time === 'number' && time > 0) localStorage.setItem(progressKey(videoId), String(time));
      } catch {
        // Player already destroyed.
      }
    };
    const interval = setInterval(persist, 5000);
    window.addEventListener('pagehide', persist);
    return () => {
      clearInterval(interval);
      window.removeEventListener('pagehide', persist);
      persist();
    };
  }, [entry.videoId]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-zinc-950 shadow-lift ring-1 ring-zinc-900/10">
      <YouTube
        videoId={entry.videoId}
        className="absolute inset-0"
        iframeClassName="size-full"
        title={entry.title}
        opts={{
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, start, rel: 0, modestbranding: 1, playsinline: 1 },
        }}
        onReady={(event) => {
          playerRef.current = event.target;
        }}
        onEnd={() => {
          localStorage.removeItem(progressKey(entry.videoId));
          onEnded?.();
        }}
      />
    </div>
  );
}
