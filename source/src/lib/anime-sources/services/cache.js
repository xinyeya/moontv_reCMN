export class TTLCache {
  constructor(max = 500, now = Date.now) { this.max = max; this.now = now; this.entries = new Map(); this.pending = new Map(); }
  async remember(key, ttl, loader) {
    const hit = this.entries.get(key);
    if (hit && hit.expires > this.now()) return hit.value;
    this.entries.delete(key);
    if (this.pending.has(key)) return this.pending.get(key);
    // Bound in-flight distinct keys as well as stored values.
    if (this.pending.size >= this.max) { const { ApiError } = await import('../utils/errors.js'); throw new ApiError('RATE_LIMIT', '服务繁忙，请稍后再试', 429); }
    const promise = Promise.resolve().then(loader).then(value => {
      if (ttl > 0) {
        for (const [k, entry] of this.entries) if (entry.expires <= this.now()) this.entries.delete(k);
        if (this.entries.size >= this.max) this.entries.delete(this.entries.keys().next().value);
        this.entries.set(key, { value, expires: this.now() + ttl });
      }
      return value;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
}
