import { NextResponse } from 'next/server';
export async function POST(){return NextResponse.json({error:'请通过原管理页面重置，避免覆盖账号及邀请码配置'},{status:409});}

export const dynamic = 'force-dynamic';
