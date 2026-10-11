import { NextRequest, NextResponse } from 'next/server';

import { getEnhancedSession } from '@/lib/enhanced-access.server';
import { recordPresence } from '@/lib/online-presence';
import { ONLINE_STATS_ENABLED } from '@/lib/online-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  if (!ONLINE_STATS_ENABLED) return new NextResponse(null, { status: 404 });
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host;
  if (origin) {
    try { if (new URL(origin).host !== host) return new NextResponse(null, { status: 403 }); }
    catch { return new NextResponse(null, { status: 403 }); }
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new NextResponse(null, { status: 403 });
  const reader = request.body?.getReader();
  if (!reader) return new NextResponse(null, { status: 400 });
  let text = ''; let bytes = 0; const decoder = new TextDecoder();
  try {
    while (!request.signal.aborted) {
      const part = await reader.read(); if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 2048) { await reader.cancel(); return new NextResponse(null, { status: 413 }); }
      text += decoder.decode(part.value, { stream: true });
    }
    if (request.signal.aborted) return new NextResponse(null, { status: 400 });
    const data = JSON.parse(text + decoder.decode());
    const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9-]{16,64}$/.test(id);
    if (!validId(data.tabId) || !validId(data.visitorId)) return new NextResponse(null, { status: 400 });
    const session = await getEnhancedSession(request);
    const username = session.authenticated ? session.username || process.env.USERNAME || '站长' : undefined;
    const accepted = recordPresence(data.tabId, { identity: username ? `user:${username}` : `guest:${data.visitorId}`, username, lastSeen: Date.now(), playing: data.playing === true, inRoom: session.authenticated && data.inRoom === true });
    return new NextResponse(null, { status: accepted ? 204 : 503, headers: { 'Cache-Control': 'no-store' } });
  } catch { return new NextResponse(null, { status: 400 }); }
  finally { reader.releaseLock(); }
}
