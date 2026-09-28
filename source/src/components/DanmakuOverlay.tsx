'use client';

import { useEffect, useRef, useState } from 'react';

export interface DanmakuComment {
  id: string;
  time: number;
  mode: 'scroll' | 'top';
  color: string;
  text: string;
}

interface ActiveDanmaku extends DanmakuComment {
  lane: number;
}

interface DanmakuOverlayProps {
  comments: DanmakuComment[];
  playerRef: {
    current: { currentTime?: number; paused?: boolean } | null;
  };
  videoKey: string;
}

const SCROLL_SECONDS = 9;
const COMMENT_LIFETIME = 5;

export default function DanmakuOverlay({
  comments,
  playerRef,
  videoKey,
}: DanmakuOverlayProps) {
  const [enabled, setEnabled] = useState(true);
  const [paused, setPaused] = useState(false);
  const [activeComments, setActiveComments] = useState<ActiveDanmaku[]>([]);
  const seenCommentsRef = useRef(new Set<string>());
  const enabledRef = useRef(enabled);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    setEnabled(true);
    setPaused(false);
    setActiveComments([]);
    seenCommentsRef.current.clear();

    let lastTime = -0.25;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;

      const currentTime = Number(player.currentTime) || 0;
      const isPaused = Boolean(player.paused);
      setPaused((previous) => (previous === isPaused ? previous : isPaused));

      if (currentTime + 0.75 < lastTime) {
        seenCommentsRef.current.clear();
        setActiveComments([]);
        lastTime = currentTime - 0.25;
      }

      if (!isPaused && enabledRef.current) {
        const scanStart =
          currentTime - lastTime > 2 ? currentTime - 0.2 : lastTime - 0.05;
        const due = comments.filter(
          (comment) =>
            !seenCommentsRef.current.has(comment.id) &&
            comment.time >= Math.max(0, scanStart) &&
            comment.time <= currentTime + 0.1
        );

        if (due.length > 0) {
          due.forEach((comment) => seenCommentsRef.current.add(comment.id));
          setActiveComments((previous) => [
            ...previous,
            ...due.map((comment, index) => ({
              ...comment,
              lane: (previous.length + index) % 7,
            })),
          ]);
        }
      }

      lastTime = currentTime;
      setActiveComments((previous) => {
        const next = previous.filter(
          (comment) => currentTime - comment.time < SCROLL_SECONDS
        );
        return next.length === previous.length ? previous : next;
      });
    }, 200);

    return () => window.clearInterval(timer);
  }, [comments, playerRef, videoKey]);

  if (comments.length === 0) return null;

  return (
    <div className='pointer-events-none absolute inset-0 z-[40] overflow-hidden rounded-xl'>
      <style>{`
        @keyframes moontv-danmaku-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(calc(-100% - 100vw)); }
        }
        @keyframes moontv-danmaku-top {
          0%, 100% { opacity: 0; }
          12%, 84% { opacity: 1; }
        }
      `}</style>
      <button
        type='button'
        onClick={() => setEnabled((value) => !value)}
        className='pointer-events-auto absolute right-3 top-3 z-10 rounded-md bg-black/60 px-2.5 py-1 text-xs font-medium text-white shadow hover:bg-black/80'
      >
        弹幕 {enabled ? '开' : '关'}
      </button>
      {enabled &&
        activeComments.map((comment) => {
          const isTop = comment.mode === 'top';
          return (
            <div
              key={comment.id}
              className='absolute max-w-none whitespace-nowrap px-2 text-lg font-semibold leading-tight text-white sm:text-2xl'
              style={{
                top: isTop ? '11%' : `${9 + comment.lane * 10}%`,
                left: isTop ? '50%' : '100%',
                transform: isTop ? 'translateX(-50%)' : undefined,
                color: comment.color,
                textShadow:
                  '1px 1px 2px #000, -1px -1px 2px #000, 1px -1px 2px #000, -1px 1px 2px #000',
                animation: isTop
                  ? `moontv-danmaku-top ${COMMENT_LIFETIME}s linear forwards`
                  : `moontv-danmaku-scroll ${SCROLL_SECONDS}s linear forwards`,
                animationPlayState: paused ? 'paused' : 'running',
              }}
            >
              {comment.text}
            </div>
          );
        })}
    </div>
  );
}
