'use client';
import Link from 'next/link';

import { UserMenu } from '@/enhanced/components/UserMenu';
export default function SettingsPage() {
  return (
    <div className='mx-auto max-w-3xl px-4 py-6'>
      <Link
        href='/enhanced/mine'
        className='mb-4 inline-block text-sm text-green-600'
      >
        ← 返回我的
      </Link>
      <UserMenu settingsPage />
    </div>
  );
}
