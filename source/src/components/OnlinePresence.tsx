'use client';

import { useEffect, useRef } from 'react';

import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

export default function OnlinePresence() {
  const inRoom = Boolean(useWatchRoomContextSafe()?.currentRoom);
  const roomRef = useRef(inRoom);
  roomRef.current = inRoom;
  useEffect(() => {
    const tabId = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    let visitorId = tabId;
    try { visitorId = localStorage.getItem('online_visitor_id') || tabId; localStorage.setItem('online_visitor_id', visitorId); } catch { /* Private browsing still counts this tab. */ }
    let pending = false; let lastSent = 0;
    const controller = new AbortController();
    const heartbeat = async () => {
      const playing = Array.from(document.querySelectorAll('video')).some(video => !video.paused && !video.ended);
      if (pending || Date.now() - lastSent < 10000 || (document.hidden && !playing && !roomRef.current)) return;
      pending = true; lastSent = Date.now();
      try { await fetch('/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabId, visitorId, playing, inRoom: roomRef.current }), signal: controller.signal, cache: 'no-store' }); } catch { /* Presence must never interrupt playback. */ }
      finally { pending = false; }
    };
    void heartbeat();
    const timer = setInterval(heartbeat, 30000);
    document.addEventListener('visibilitychange', heartbeat);
    return () => { clearInterval(timer); controller.abort(); document.removeEventListener('visibilitychange', heartbeat); };
  }, []);
  return null;
}
