// Local-only Socket.IO load probe. Uses distinct signed test identities; never prints the secret.
const { createHmac } = require('crypto');
const { readFileSync } = require('fs');
const { io } = require('socket.io-client');
const assert = require('assert/strict');
const origin = process.env.WATCH_TEST_ORIGIN || 'http://127.0.0.1:3212';
if (!['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) throw new Error('This test is restricted to localhost');
const settings = Object.fromEntries(readFileSync('../.env', 'utf8').split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line)).map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1).replace(/^['"]|['"]$/g, '')]; }));
const secret = process.env.PASSWORD || settings.MOONTV_PASSWORD;
const clients = [];
let heartbeat;
let audioTimer;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function connect(name) {
  const payload = Buffer.from(JSON.stringify({ name, allowed: true, exp: Date.now() + 300000 })).toString('base64url');
  const token = `${payload}.${createHmac('sha256', secret).update(payload).digest('hex')}`;
  const socket = io(origin, { transports: ['websocket'], reconnection: false, auth: { token }, extraHeaders: { Origin: origin } });
  clients.push(socket);
  return new Promise((resolve, reject) => { socket.once('connect', () => resolve(socket)); socket.once('connect_error', reject); });
}
function ack(socket, event, body) {
  return new Promise((resolve, reject) => socket.timeout(5000).emit(event, body, (error, result) => error ? reject(error) : result.success ? resolve(result) : reject(new Error(result.error))));
}
(async () => {
  let received = 0, sent = 0, chat = 0, chatReceived = 0, audioReceived = 0, audioSent = 0, relayRejected = false; const rooms = []; const hosts = [];
  for (let r = 0; r < 4; r++) {
    const host = await connect(process.env.WATCH_TEST_OWNER || 'admin'); hosts.push(host);
    const result = await ack(host, 'room:create', { name: `audit-${r}`, userName: `audit-${r}-host`, isPublic: false }); rooms.push(result.room.id);
    for (let g = 0; g < 7; g++) {
      const guest = await connect(`audit-${r}-g${g}`);
      guest.on('play:update', () => received++);
      guest.on('chat:message', () => chatReceived++);
      guest.on('voice:audio-chunk', data => { assert(data.audioData instanceof ArrayBuffer || Buffer.isBuffer(data.audioData)); audioReceived++; });
      await ack(guest, 'room:join', { roomId: result.room.id, userName: `audit-${r}-g${g}` });
    }
  }
  let rejected = false;
  try { await connect('audit-overflow'); } catch { rejected = true; }
  assert(rejected, '33rd connection was not rejected');
  const guest = clients[1];
  const snapshot = socket => ack(socket, 'room:join', { roomId: rooms[0] });
  const initial = { type: 'play', currentTime: 10, isPlaying: true, playbackRate: 1, videoId: 'test', source: 'test', episode: 1, page: '/play' };
  hosts[0].emit('play:update', initial);
  await snapshot(hosts[0]);
  guest.emit('play:pause');
  assert.equal((await snapshot(guest)).room.currentState.isPlaying, true, 'ordinary member paused room');
  await ack(hosts[0], 'room:grant-control', { targetUserId: guest.id });
  guest.emit('play:pause');
  assert.equal((await snapshot(guest)).room.currentState.isPlaying, false, 'granted member cannot pause');
  let denied = false;
  try { await ack(guest, 'room:grant-control', { targetUserId: clients[2].id }); } catch { denied = true; }
  assert(denied, 'granted member escalated permission');
  await ack(hosts[0], 'room:revoke-control', { targetUserId: guest.id });
  guest.emit('play:seek', 200);
  assert((await snapshot(guest)).room.currentState.currentTime < 20, 'revoked member changed position');
  let full = false;
  try { await ack(hosts[1], 'room:join', { roomId: rooms[0] }); } catch { full = true; }
  assert(full, 'ninth room member admitted');
  hosts[0].emit('voice:offer', null);
  hosts[0].emit('screen:offer', null);
  let leaked = false;
  hosts[1].on('voice:offer', () => { leaked = true; });
  hosts[0].emit('voice:offer', { targetUserId: hosts[1].id, offer: { type: 'offer', sdp: 'valid' } });
  await sleep(100);
  assert(!leaked, 'cross-room signaling leaked');
  let offers = 0;
  for (const peer of clients.slice(1, 8)) {
    peer.on('voice:offer', () => { offers++; });
    hosts[0].emit('voice:offer', { targetUserId: peer.id, offer: { type: 'offer', sdp: 's'.repeat(14000) } });
    for (let c = 0; c < 4; c++) hosts[0].emit('voice:ice', { targetUserId: peer.id, candidate: { candidate: 'candidate valid' } });
  }
  await snapshot(hosts[0]); await sleep(100);
  assert.equal(offers, 7, 'valid P2P initialization burst was rejected');
  received = 0;
  heartbeat = setInterval(() => clients.forEach(c => c.connected && c.emit('heartbeat')), 15000);
  hosts[2].on('voice:relay-unavailable', () => { relayRejected = true; });
  const frame = { audioData: Buffer.alloc(2048, 1), sampleRate: 16000 };
  audioTimer = setInterval(() => {
    hosts.slice(0, 2).forEach(host => { host.emit('voice:audio-chunk', frame); audioSent++; });
  }, 64);
  await sleep(200);
  hosts[2].emit('voice:audio-chunk', frame);
  const started = Date.now();
  for (let tick = 0; tick < 9; tick++) {
    for (const host of hosts) {
      host.emit('play:update', { type: 'play', url: 'https://example.test/video.m3u8', currentTime: tick * 5, isPlaying: true, playbackRate: 1, videoId: 'test', source: 'test', videoName: 'test', episode: 1, page: '/play' }); sent++;
      host.emit('chat:message', { content: '负载验证', type: 'text' }); chat++;
    }
    await sleep(5000);
  }
  clearInterval(heartbeat);
  clearInterval(audioTimer);
  await sleep(500);
  assert.equal(received, sent * 7, 'playback deliveries lost');
  assert.equal(chatReceived, chat * 7, 'chat deliveries lost');
  assert(audioReceived >= audioSent * 7 * 0.95, 'binary audio delivery rate below 95%');
  assert(relayRejected, 'third relay speaker was not rejected');
  assert.equal(clients.filter(c => c.connected).length, 32, 'valid clients disconnected under normal load');
  console.log(JSON.stringify({ clients: 32, rooms: 4, elapsedSeconds: (Date.now() - started) / 1000, broadcasts: sent, deliveries: received, chats: chat, chatDeliveries: chatReceived, overflowRejected: rejected, audioSent, audioReceived, thirdRelayRejected: relayRejected, permissionsAndMalformedSignals: 'passed', p2pOffers: offers }));
  hosts.forEach(h => h.emit('room:leave'));
  await sleep(250);
})().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => { clearInterval(heartbeat); clearInterval(audioTimer); clients.forEach(c => c.disconnect()); });
