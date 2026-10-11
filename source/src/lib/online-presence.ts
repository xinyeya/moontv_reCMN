export const ONLINE_TTL_MS = 90000;
export interface PresenceEntry {
  identity: string;
  username?: string;
  lastSeen: number;
  playing: boolean;
  inRoom: boolean;
}
const state = globalThis as typeof globalThis & { moonOnlinePresence?: Map<string, PresenceEntry> };
const entries = state.moonOnlinePresence ||= new Map<string, PresenceEntry>();
function prune(now: number) {
  entries.forEach((entry, id) => { if (now - entry.lastSeen > ONLINE_TTL_MS) entries.delete(id); });
}
export function recordPresence(id: string, entry: PresenceEntry, now = Date.now()): boolean {
  prune(now);
  const previous = entries.get(id);
  if (previous && previous.identity === entry.identity && now - previous.lastSeen < 10000) return true;
  if (!previous && entries.size >= 2048) return false;
  entries.set(id, { ...entry, lastSeen: now });
  return true;
}
export function getOnlinePresence(now = Date.now()) {
  prune(now);
  const people = new Map<string, PresenceEntry & { tabs: number }>();
  for (const entry of Array.from(entries.values())) {
    const old = people.get(entry.identity);
    people.set(entry.identity, { ...entry, lastSeen: Math.max(entry.lastSeen, old?.lastSeen || 0), playing: entry.playing || Boolean(old?.playing), inRoom: entry.inRoom || Boolean(old?.inRoom), tabs: (old?.tabs || 0) + 1 });
  }
  const all = Array.from(people.values());
  return {
    online: all.length,
    loggedIn: all.filter(p => p.username).length,
    guests: all.filter(p => !p.username).length,
    playing: all.filter(p => p.playing).length,
    inRoom: all.filter(p => p.inRoom).length,
    tabs: entries.size,
    users: all.filter(p => p.username).map(({ username, playing, inRoom, lastSeen, tabs }) => ({ username, playing, inRoom, lastSeen, tabs })),
    updatedAt: now,
    windowSeconds: ONLINE_TTL_MS / 1000,
  };
}
