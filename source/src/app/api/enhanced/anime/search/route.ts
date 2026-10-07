import { NextRequest, NextResponse } from 'next/server';
import { searchAnime, animeErrorStatus } from '@/lib/anibridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const keyword = new URL(request.url).searchParams.get('q')?.trim();
  if (!keyword || keyword.length > 100) return NextResponse.json({ error: '请输入有效关键词' }, { status: 400 });
  try {
    return NextResponse.json(await searchAnime(keyword), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: animeErrorStatus(error) });
  }
}
