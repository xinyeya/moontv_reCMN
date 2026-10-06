/* eslint-disable no-console */

import { NextRequest, NextResponse } from "next/server";

import { getCacheTime,getConfig } from "@/enhanced/lib/config";

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  console.log('custom_category', req.url);
  const config = await getConfig();
  const cacheTime = await getCacheTime();
  
  return NextResponse.json(config.CustomCategories, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}