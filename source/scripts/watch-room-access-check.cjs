// Run only against the disposable audit container on port 3212 (never production).
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { io } = require('socket.io-client');
const origin = 'http://127.0.0.1:3212';
const secret = process.env.PASSWORD || readFileSync('../.env', 'utf8').split(/\r?\n/).find(line => line.startsWith('MOONTV_PASSWORD=')).slice('MOONTV_PASSWORD='.length).replace(/^['"]|['"]$/g, '');
const clients = [];
const owner = process.env.WATCH_TEST_OWNER || 'admin';
const suffix = randomBytes(3).toString('hex');
const ordinary = `ordinary${suffix}`, vip = `vip${suffix}`;
function cookie(username) {
  return `auth=${encodeURIComponent(JSON.stringify({ username, timestamp: Date.now(), signature: createHmac('sha256', secret).update(username).digest('hex') }))}`;
}
async function request(path, username, body) {
  return fetch(origin + path, { method: body ? 'POST' : 'GET', headers: { ...(username ? { Cookie: cookie(username) } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function json(path, username, body) {
  const response = await request(path, username, body);
  assert(response.ok, `${path}: ${response.status}`);
  return response.json();
}
async function connect(username) {
  const { token } = await json('/api/watch-room-auth', username);
  const socket = io(origin, { transports: ['websocket'], reconnection: false, auth: { token }, extraHeaders: { Origin: origin } });
  clients.push(socket);
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
  return socket;
}
function ack(socket, event, data) {
  return new Promise((resolve, reject) => socket.timeout(7000).emit(event, data, (error, result) => error ? reject(error) : resolve(result)));
}
(async () => {
  assert.equal((await request('/api/admin/online', owner)).status, 404);
  assert.equal((await request('/api/presence', owner, { tabId: 'unused', visitorId: 'unused' })).status, 404);
  for (const username of [ordinary, vip]) await json('/api/admin/user', owner, { action: 'add', targetUsername: username, targetPassword: randomBytes(16).toString('hex') });
  await json('/api/admin/enhanced-access', owner, { everyone: true, usernames: [vip] });
  for (const [username, expected] of [[owner, true], [vip, true], [ordinary, false]]) {
    const config = await json('/api/server-config', username);
    assert.equal(config.WatchRoom.canCreateRoom, expected);
    const ticket = await json('/api/watch-room-auth', username);
    assert.equal(JSON.parse(Buffer.from(ticket.token.split('.')[0], 'base64url')).allowed, expected);
  }
  const host = await connect(owner), member = await connect(ordinary), vipClient = await connect(vip);
  assert.equal((await ack(member, 'room:create', { name: 'denied' })).success, false);
  const room = (await ack(host, 'room:create', { name: 'owner room' })).room;
  assert(room);
  assert.equal((await ack(member, 'room:join', { roomId: room.id })).success, true);
  assert.equal((await ack(host, 'room:grant-control', { targetUserId: member.id })).success, true);
  // Cooldown is per connection: use a new ordinary connection to test creation after control grant.
  const another = await connect(ordinary);
  assert.equal((await ack(another, 'room:create', { name: 'ordinary denied' })).success, false);
  await json('/api/admin/enhanced-access', owner, { everyone: true, usernames: [] });
  // The VIP socket still carries its old allowed=true ticket; current policy must prevail.
  assert.equal((await ack(vipClient, 'room:create', { name: 'revoked denied' })).success, false);
  await json('/api/admin/enhanced-access', owner, { everyone: true, usernames: [vip] });
  const freshVip = await connect(vip);
  assert.equal((await ack(freshVip, 'room:create', { name: 'vip room' })).success, true);
  console.log('PASS: owner/VIP create; ordinary join/control; everyone does not grant creation; stale VIP denied; statistics disabled.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => clients.forEach(socket => socket.disconnect()));
