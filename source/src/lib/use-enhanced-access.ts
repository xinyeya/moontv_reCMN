'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

export function useEnhancedAccess() {
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      fetch('/api/enhanced-access', { cache: 'no-store' })
        .then((response) =>
          response.ok ? response.json() : { allowed: false }
        )
        .then((result) => {
          if (active) setAllowed(result.allowed === true);
        })
        .catch(() => {
          if (active) setAllowed(false);
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('enhanced-access-changed', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('enhanced-access-changed', refresh);
    };
  }, [pathname]);
  return allowed;
}
