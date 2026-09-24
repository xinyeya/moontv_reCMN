/* eslint-disable no-console */

import { NextRequest } from 'next/server';

import { getStorage } from './db';
import { ActivityLog, ClientDevice } from './types';

export function detectClientDevice(request: NextRequest): ClientDevice {
  const declared = request.headers.get('x-maoying-client')?.toLowerCase();
  if (declared === 'android') return 'android';
  if (declared === 'pc') return 'pc';

  const userAgent = request.headers.get('user-agent') || '';
  if (/android|maoying/i.test(userAgent)) return 'android';
  if (/windows|macintosh|linux|cros/i.test(userAgent)) return 'pc';
  return 'other';
}

export async function recordActivity(
  username: string,
  request: NextRequest,
  data: Omit<ActivityLog, 'id' | 'device' | 'created_at'> & {
    device?: ClientDevice;
    created_at?: number;
  }
): Promise<void> {
  try {
    const storage = getStorage();
    if (!storage?.addActivityLog) return;
    await storage.addActivityLog(username, {
      ...data,
      id: crypto.randomUUID(),
      device: data.device || detectClientDevice(request),
      created_at: data.created_at || Date.now(),
    });
  } catch (error) {
    // 审计失败不能阻断用户的正常操作。
    console.warn('记录用户行为失败:', error);
  }
}
