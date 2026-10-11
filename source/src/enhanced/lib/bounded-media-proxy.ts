// Shared process budget: buffers are bounded even when Content-Length is absent.
let active = 0;
const MAX_BYTES = 8 * 1024 * 1024;
export async function boundedMediaProxy(url: string, callerSignal: AbortSignal): Promise<Response> {
  if (active >= 2) return new Response('分片代理繁忙，请稍后重试', { status: 503, headers: { 'Retry-After': '2' } });
  active++;
  const controller = new AbortController();
  const abort = () => controller.abort();
  callerSignal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    if (callerSignal.aborted) controller.abort();
    const upstream = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!upstream.ok || !upstream.body) return new Response('上游分片不可用', { status: 502 });
    if (Number(upstream.headers.get('content-length')) > MAX_BYTES) { controller.abort(); return new Response('分片超过 8 MiB 限额', { status: 413 }); }
    reader = upstream.body.getReader();
    const chunks: Uint8Array[] = []; let length = 0;
    while (!controller.signal.aborted) {
      const part = await reader.read(); if (part.done) break;
      length += part.value.byteLength;
      if (length > MAX_BYTES) { controller.abort(); return new Response('分片超过 8 MiB 限额', { status: 413 }); }
      chunks.push(part.value);
    }
    controller.signal.throwIfAborted();
    const result = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
    return new Response(result, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' } });
  } catch { return new Response('分片代理超时或已取消', { status: 504 }); }
  finally { await reader?.cancel().catch(() => undefined); controller.abort(); clearTimeout(timer); callerSignal.removeEventListener('abort', abort); active--; }
}
