import { NextResponse } from 'next/server';
import { getAnimeCatalog } from '@/lib/anime-sources/index.js';
import { animeErrorStatus } from '@/lib/anibridge';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    return NextResponse.json(await getAnimeCatalog().manager.get('yinhua').calendar(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: animeErrorStatus(error) });
  }
}
