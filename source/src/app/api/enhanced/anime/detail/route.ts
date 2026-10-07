import { NextRequest, NextResponse } from 'next/server';
import { getAnimeDetail, animeErrorStatus } from '@/lib/anibridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Full canonical catalog, including all Yinhua lines and optional otage matches.
export async function GET(request: NextRequest) {
  const query = new URL(request.url).searchParams;
  try {
    const result = await getAnimeDetail(query.get('id') || '', query.get('otage') || undefined);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: animeErrorStatus(error) });
  }
}
