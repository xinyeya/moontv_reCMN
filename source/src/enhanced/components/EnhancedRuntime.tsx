'use client';
import { useEffect, useState } from 'react';
export default function EnhancedRuntime({config,children}:{config:Record<string,unknown>;children:React.ReactNode}) {
 const [ready,setReady]=useState(false);
 useEffect(()=>{const w=window as unknown as {RUNTIME_CONFIG:Record<string,unknown>};const previous=w.RUNTIME_CONFIG;w.RUNTIME_CONFIG={...previous,...config};setReady(true);return ()=>{w.RUNTIME_CONFIG=previous;};},[config]);
 return ready?<>{children}</>:<div className='p-8 text-center'>正在加载增强功能…</div>;
}
