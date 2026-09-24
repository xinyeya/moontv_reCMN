/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { Favorite, PlayRecord } from '@/lib/types';

export const runtime = 'nodejs';

function splitStorageKey(key: string): [string, string] | null {
  const separator = key.indexOf('+');
  if (separator <= 0 || separator === key.length - 1) return null;
  return [key.slice(0, separator), key.slice(separator + 1)];
}

export async function POST(request: NextRequest) {
  try {
    const auth = getAuthInfoFromCookie(request);
    if (!auth?.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const config = await getConfig();
    const user = config.UserConfig.Users.find(
      (item) => item.username === auth.username
    );
    if (user?.banned) {
      return NextResponse.json({ error: '用户已被封禁' }, { status: 403 });
    }

    const body = await request.json();
    const playRecords =
      body.playRecords && typeof body.playRecords === 'object'
        ? (body.playRecords as Record<string, PlayRecord>)
        : {};
    const favorites =
      body.favorites && typeof body.favorites === 'object'
        ? (body.favorites as Record<string, Favorite>)
        : {};
    const searchHistory = Array.isArray(body.searchHistory)
      ? body.searchHistory.filter((item: unknown) => typeof item === 'string')
      : [];

    if (
      Object.keys(playRecords).length > 1000 ||
      Object.keys(favorites).length > 1000 ||
      searchHistory.length > 100
    ) {
      return NextResponse.json({ error: '迁移数据量过大' }, { status: 413 });
    }

    let migratedPlayRecords = 0;
    let migratedFavorites = 0;

    for (const [key, record] of Object.entries(playRecords)) {
      const parsed = splitStorageKey(key);
      if (!parsed || !record?.title || !record?.source_name) continue;
      const [source, id] = parsed;
      const existing = await db.getPlayRecord(auth.username, source, id);
      if (!existing || (record.save_time || 0) > (existing.save_time || 0)) {
        await db.savePlayRecord(auth.username, source, id, {
          ...record,
          source,
          save_time: record.save_time || Date.now(),
        });
        migratedPlayRecords += 1;
      }
    }

    for (const [key, favorite] of Object.entries(favorites)) {
      const parsed = splitStorageKey(key);
      if (!parsed || !favorite?.title || !favorite?.source_name) continue;
      const [source, id] = parsed;
      const existing = await db.getFavorite(auth.username, source, id);
      if (!existing || (favorite.save_time || 0) > (existing.save_time || 0)) {
        await db.saveFavorite(auth.username, source, id, {
          ...favorite,
          source,
          save_time: favorite.save_time || Date.now(),
        });
        migratedFavorites += 1;
      }
    }

    for (const keyword of searchHistory.slice(0, 20).reverse()) {
      await db.addSearchHistory(auth.username, keyword);
    }

    return NextResponse.json({
      ok: true,
      migrated: {
        playRecords: migratedPlayRecords,
        favorites: migratedFavorites,
        searchHistory: Math.min(searchHistory.length, 20),
      },
    });
  } catch (error) {
    console.error('旧本地数据迁移失败:', error);
    return NextResponse.json({ error: '旧本地数据迁移失败' }, { status: 500 });
  }
}
