/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { detectClientDevice, recordActivity } from '@/lib/activity';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { DownloadRecord } from '@/lib/types';

export const runtime = 'nodejs';

async function getActiveUsername(request: NextRequest): Promise<string | null> {
  const auth = getAuthInfoFromCookie(request);
  if (!auth?.username) return null;
  const config = await getConfig();
  const user = config.UserConfig.Users.find(
    (item) => item.username === auth.username
  );
  if (user?.banned) return null;
  return auth.username;
}

export async function GET(request: NextRequest) {
  const username = await getActiveUsername(request);
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const storage = getStorage();
  const records = await storage.getDownloadRecords?.(username);
  return NextResponse.json(records || [], {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: NextRequest) {
  const username = await getActiveUsername(request);
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const storage = getStorage();
  if (!storage.saveDownloadRecord) {
    return NextResponse.json(
      { error: '当前存储模式不支持下载记录' },
      { status: 400 }
    );
  }

  const body = await request.json();
  if (!body.title || !body.source || !body.media_id) {
    return NextResponse.json(
      { error: '缺少影片名称、影片ID或来源' },
      { status: 400 }
    );
  }

  const now = Date.now();
  const id = String(
    body.id || `${body.source}:${body.media_id}:${body.episode_id || 'movie'}`
  );
  const allowedStatuses = new Set([
    'queued',
    'downloading',
    'paused',
    'completed',
    'failed',
    'deleted',
  ]);
  const status = allowedStatuses.has(body.status) ? body.status : 'queued';
  const record: DownloadRecord = {
    id,
    media_id: String(body.media_id),
    episode_id: body.episode_id ? String(body.episode_id) : undefined,
    title: String(body.title),
    episode_title: body.episode_title ? String(body.episode_title) : undefined,
    cover: String(body.cover || ''),
    source: String(body.source),
    source_name: String(body.source_name || body.source),
    status,
    progress: Number.isFinite(Number(body.progress))
      ? Math.max(0, Math.min(100, Number(body.progress)))
      : 0,
    downloaded_bytes: Number(body.downloaded_bytes) || 0,
    total_bytes: Number(body.total_bytes) || 0,
    device: detectClientDevice(request),
    created_at: Number(body.created_at) || now,
    updated_at: now,
    completed_at: status === 'completed' ? now : undefined,
  };

  await storage.saveDownloadRecord(username, record);
  if (body.event === 'created' || status === 'queued') {
    await recordActivity(username, request, {
      action: 'download',
      title: record.title,
      source: record.source,
      source_name: record.source_name,
      media_id: record.media_id,
      episode: record.episode_title || record.episode_id,
    });
  }
  return NextResponse.json({ ok: true, record });
}

export async function DELETE(request: NextRequest) {
  const username = await getActiveUsername(request);
  if (!username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const id = request.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: '缺少下载记录ID' }, { status: 400 });
  }
  const storage = getStorage();
  await storage.deleteDownloadRecord?.(username, id);
  return NextResponse.json({ ok: true });
}
