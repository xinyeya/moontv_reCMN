import { NextRequest, NextResponse } from 'next/server';
import { getAnimePlayback, animeErrorStatus } from '@/lib/anibridge';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest, context: { params: Promise<{ id: string; choice: string }> }) {
  try {
    const { id, choice } = await context.params;
    const media = await getAnimePlayback(id, choice.replace(/\.m3u8$/, ''), new URL(request.url).searchParams.get('otage') || undefined);
    if (new URL(request.url).searchParams.get('resolve') === '1') return NextResponse.json(media, { headers: { 'Cache-Control': 'no-store' } });
    return new NextResponse(null, { status: 302, headers: { Location: media.url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: animeErrorStatus(error) });
  }
}
