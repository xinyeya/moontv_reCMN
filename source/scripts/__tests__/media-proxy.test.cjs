const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('fs');
const Module = require('module');
const ts = require('typescript');
const source = readFileSync('src/enhanced/lib/bounded-media-proxy.ts', 'utf8');
const compiled = new Module('bounded-media-proxy', module);
compiled._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, 'bounded-media-proxy.js');
const { boundedMediaProxy } = compiled.exports;

test('normal fragment is returned and declared oversize is rejected', async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => new Response('fragment');
    const response = await boundedMediaProxy('https://test', new AbortController().signal);
    assert.equal(response.status, 200); assert.equal(await response.text(), 'fragment');
    global.fetch = async () => new Response('fragment', { headers: { 'Content-Length': String(9 * 1024 * 1024) } });
    assert.equal((await boundedMediaProxy('https://test', new AbortController().signal)).status, 413);
  } finally { global.fetch = original; }
});
test('chunked fragment cannot bypass size limit', async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(5 * 1024 * 1024)); controller.enqueue(new Uint8Array(4 * 1024 * 1024)); controller.close(); } }));
    assert.equal((await boundedMediaProxy('https://test', new AbortController().signal)).status, 413);
  } finally { global.fetch = original; }
});
test('third simultaneous request is rejected and slots recover after completion', async () => {
  const original = global.fetch; const pending = [];
  try {
    global.fetch = () => new Promise(resolve => pending.push(resolve));
    const first = boundedMediaProxy('https://test', new AbortController().signal);
    const second = boundedMediaProxy('https://test', new AbortController().signal);
    assert.equal((await boundedMediaProxy('https://test', new AbortController().signal)).status, 503);
    pending.forEach(resolve => resolve(new Response('ok')));
    assert.equal((await first).status, 200); assert.equal((await second).status, 200);
    global.fetch = async () => new Response('ok');
    assert.equal((await boundedMediaProxy('https://test', new AbortController().signal)).status, 200);
  } finally { global.fetch = original; }
});
test('caller cancellation aborts upstream and releases concurrency slot', async () => {
  const original = global.fetch;
  try {
    global.fetch = (_, options) => new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
    const caller = new AbortController(); const request = boundedMediaProxy('https://test', caller.signal); caller.abort();
    assert.equal((await request).status, 504);
  } finally { global.fetch = original; }
});
