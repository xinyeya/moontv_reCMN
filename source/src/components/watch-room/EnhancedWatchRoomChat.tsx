'use client';

import { usePathname } from 'next/navigation';

import ChatFloatingWindow from './ChatFloatingWindow';

export default function EnhancedWatchRoomChat() {
  const pathname = usePathname();
  return pathname === '/enhanced' || pathname.startsWith('/enhanced/') ? (
    <ChatFloatingWindow />
  ) : null;
}
