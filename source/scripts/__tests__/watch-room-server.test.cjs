const { test } = require('node:test');
const assert = require('node:assert/strict');
const { WatchRoomServer } = require('../watch-room-server.cjs');

function fixture(options) {
  const sent = []; const sockets = new Map(); let connection;
  const io = { on: (_, f) => { connection = f; }, sockets: { sockets }, to: target => ({ emit: (event, data) => sent.push({ target, event, data }) }) };
  const server = new WatchRoomServer(io, options);
  function client(id) {
    const handlers = {}; const groups = new Set(); let middleware;
    const socket = { id, data: { account: id, enhanced: true }, handshake: { issued: Date.now() },
      on: (e, f) => { handlers[e] = f; return socket; }, use: f => { middleware = f; },
      emit: (event, data) => sent.push({ target: id, event, data }),
      join: r => groups.add(r), leave: r => groups.delete(r),
      to: target => { const operator = { emit: (event, data) => sent.push({ target, event, data }) }; operator.volatile = operator; return operator; },
      disconnect: () => { handlers.disconnect?.(); sockets.delete(id); }, groups,
      call: (event, ...args) => { let result; handlers[event](...args, r => { result = r; }); return result; },
      callAsync: (event, ...args) => new Promise(resolve => handlers[event](...args, resolve)),
      packet: (event, ...args) => { let result; const ack = r => { result = r; }; middleware([event, ...args, ack], () => handlers[event]?.(...args, ack)); return result; },
    };
    sockets.set(id, socket); connection(socket); return socket;
  }
  return { server, sent, client };
}
const create = c => c.call('room:create', { name: 'room', userName: c.id, isPublic: true }).room;
const state = { type: 'play', currentTime: 10, isPlaying: true, playbackRate: 1, videoId: 'video', source: 'source', page: '/play' };
function scenario(name, fn) { test(name, () => { const f = fixture(); try { fn(f); } finally { f.server.destroy(); } }); }

scenario('ordinary users can join and receive control, but cannot create rooms', f => {
  const host = f.client('host'); const room = create(host);
  const guest = f.client('guest'); guest.data.enhanced = false;
  assert.equal(guest.call('room:create', { name: 'denied' }).success, false);
  assert.equal(guest.call('room:join', { roomId: room.id }).success, true);
  host.call('play:update', state);
  assert.equal(host.call('room:grant-control', { targetUserId: guest.id }).success, true);
  guest.call('play:pause');
  assert.equal(f.server.rooms.get(room.id).currentState.isPlaying, false);
  assert.equal(guest.call('room:create', { name: 'still denied' }).success, false);
});

test('creation rechecks current authorization instead of trusting a stale ticket', async () => {
  let allowed = false;
  const f = fixture({ authorizeCreate: async () => allowed });
  try {
    const client = f.client('vip');
    assert.equal((await client.callAsync('room:create', { name: 'denied' })).success, false);
    await new Promise(resolve => setImmediate(resolve));
    allowed = true;
    assert.equal((await client.callAsync('room:create', { name: 'allowed' })).success, true);
    await new Promise(resolve => setImmediate(resolve));
    allowed = false;
    assert.equal((await client.callAsync('room:create', { name: 'revoked' })).success, false);
    assert.equal(f.server.rooms.size, 1);
  } finally { f.server.destroy(); }
});

scenario('pause/play/seek immediately persist authoritative state for late join', f => {
  const host = f.client('host'); const room = create(host);
  host.call('play:update', state); host.call('play:pause');
  const guest = f.client('guest');
  const joined = guest.call('room:join', { roomId: room.id, userName: 'guest' });
  assert.equal(joined.room.currentState.isPlaying, false);
  host.call('play:seek', 100); assert.equal(f.server.rooms.get(room.id).currentState.currentTime, 100);
  host.call('play:play'); assert.equal(f.server.rooms.get(room.id).currentState.isPlaying, true);
});
scenario('unauthorized playback does not mutate state', f => {
  const host = f.client('host'); const room = create(host); host.call('play:update', state);
  const guest = f.client('guest'); guest.call('room:join', { roomId: room.id, userName: 'guest' });
  guest.call('play:seek', 100); guest.call('play:pause'); guest.call('play:update', { ...state, currentTime: 200 });
  assert.equal(f.server.rooms.get(room.id).currentState.currentTime, 10);
  assert.equal(f.server.rooms.get(room.id).currentState.isPlaying, true);
});
scenario('only host grants/revokes control; granted member cannot grant others; leave revokes', f => {
  const host = f.client('host'); const room = create(host); host.call('play:update', state);
  const guest = f.client('guest'); const other = f.client('other');
  for (const c of [guest, other]) c.call('room:join', { roomId: room.id });
  assert.equal(guest.call('room:grant-control', { targetUserId: other.id }).success, false);
  assert(host.call('room:grant-control', { targetUserId: guest.id }).success);
  guest.call('play:pause'); assert.equal(f.server.rooms.get(room.id).currentState.isPlaying, false);
  guest.call('play:seek', 77); assert.equal(f.server.rooms.get(room.id).currentState.currentTime, 77);
  assert.equal(guest.call('room:grant-control', { targetUserId: other.id }).success, false);
  host.call('room:revoke-control', { targetUserId: guest.id });
  guest.call('play:seek', 100); assert.equal(f.server.rooms.get(room.id).currentState.currentTime, 77);
  host.call('room:grant-control', { targetUserId: guest.id }); guest.call('room:leave');
  assert(!f.server.rooms.get(room.id).controllers.has(guest.id));
});
scenario('host token cannot give another account ownership; original host can reconnect', f => {
  const host = f.client('host'); const room = create(host); const other = f.client('other');
  const joined = other.call('room:join', { roomId: room.id, ownerToken: room.ownerToken });
  assert.notEqual(joined.room.ownerId, other.id);
  host.disconnect(); const reconnect = f.client('host-new'); reconnect.data.account = 'host';
  const result = reconnect.call('room:join', { roomId: room.id, ownerToken: room.ownerToken });
  assert.equal(result.room.ownerId, reconnect.id);
});
scenario('room switching removes old subscriptions and old member records', f => {
  const a = f.client('a'); const first = create(a); const b = f.client('b'); const second = create(b);
  const guest = f.client('guest'); guest.call('room:join', { roomId: first.id, userName: 'guest' });
  guest.call('room:join', { roomId: second.id, userName: 'guest' });
  assert(!f.server.members.get(first.id).has(guest.id)); assert.deepEqual([...guest.groups], [second.id]);
  guest.call('room:leave'); assert.equal(guest.groups.size, 0);
});
scenario('creating another room disbands the previous owned room', f => {
  const host = f.client('host'); const old = create(host); const newer = create(host);
  assert(!f.server.rooms.has(old.id)); assert.deepEqual([...host.groups], [newer.id]);
});
scenario('host disband removes guest subscriptions and relay slots as well as routing', f => {
  const host = f.client('host'); const room = create(host); const guest = f.client('guest');
  guest.call('room:join', { roomId: room.id });
  guest.packet('voice:audio-chunk', { audioData: Buffer.alloc(2048), sampleRate: 16000 });
  host.call('room:leave');
  assert.equal(guest.groups.size, 0); assert.equal(f.server.socketToRoom.size, 0);
  assert.equal(f.server.relaySpeakers.size, 0); assert(!f.server.rooms.has(room.id));
});
scenario('same room repeated join preserves host and member count', f => {
  const host = f.client('host'); const room = create(host);
  const result = host.call('room:join', { roomId: room.id, userName: 'host' });
  assert.equal(result.room.ownerToken, room.ownerToken); assert.equal(result.members.length, 1);
});
scenario('voice and screen signals cannot cross rooms or accept malformed data', f => {
  const a = f.client('a'); create(a); const b = f.client('b'); create(b);
  for (const prefix of ['voice', 'screen']) for (const event of ['offer', 'answer', 'ice']) {
    assert.doesNotThrow(() => a.call(`${prefix}:${event}`, null));
    a.call(`${prefix}:${event}`, { targetUserId: 'b', offer: { type: 'offer', sdp: 'test' }, answer: { type: 'answer', sdp: 'test' }, candidate: { candidate: 'test' } });
  }
  assert(!f.sent.some(x => x.target === 'b' && /^(voice|screen):/.test(x.event)));
});
scenario('valid same-room voice signaling still works', f => {
  const host = f.client('host'); const room = create(host); const guest = f.client('guest');
  guest.call('room:join', { roomId: room.id, userName: 'guest' });
  host.call('voice:offer', { targetUserId: guest.id, offer: { type: 'offer', sdp: 'valid' } });
  assert(f.sent.some(x => x.target === guest.id && x.event === 'voice:offer'));
});
scenario('malformed events and missing acknowledgements do not escape handlers', f => {
  const host = f.client('host'); create(host);
  for (const event of ['room:create', 'room:join', 'screen:helper-register', 'screen:start', 'voice:audio-chunk']) assert.doesNotThrow(() => host.call(event, null));
});
scenario('deleting a room clears every routing map and subscription', f => {
  const host = f.client('host'); const room = create(host); const guest = f.client('guest'); guest.call('room:join', { roomId: room.id, userName: 'guest' });
  f.server.deleteRoom(room.id); assert.equal(f.server.socketToRoom.size, 0); assert.equal(guest.groups.size, 0);
  assert.doesNotThrow(() => host.call('play:update', state));
});
scenario('room credentials never appear in public lists or guest responses', f => {
  const host = f.client('host'); const room = create(host); const guest = f.client('guest');
  const result = guest.call('room:join', { roomId: room.id, userName: 'guest' });
  assert(!JSON.stringify(result).includes(room.ownerToken)); assert(!JSON.stringify(guest.call('room:list')).includes(room.ownerToken));
});
scenario('room capacity is 8, total rooms 16, repeated reconnect does not grow maps', f => {
  const host = f.client('host'); const room = create(host);
  for (let i = 0; i < 7; i++) assert(f.client(`g${i}`).call('room:join', { roomId: room.id, userName: 'guest' }).success);
  assert.equal(f.client('overflow').call('room:join', { roomId: room.id, userName: 'guest' }).success, false);
  for (let i = 0; i < 15; i++) create(f.client(`host-${i}`));
  assert.equal(f.client('too-many-rooms').call('room:create', { name: 'room', userName: 'test' }).success, false);
});
scenario('flooding packets disconnects offender and releases owned room', f => {
  const host = f.client('host'); const room = create(host);
  for (let i = 0; i < 82; i++) host.packet('play:update', state);
  assert(!f.server.socketToRoom.has('host')); assert(!f.server.members.get(room.id).has('host'));
});
scenario('global congestion cannot bypass each connection flood budget', f => {
  const host = f.client('host'); create(host);
  f.server.incomingBudget = { messages: 0, bytes: 0, at: Date.now() };
  for (let i = 0; i < 82; i++) host.packet('heartbeat');
  assert(!f.server.socketToRoom.has(host.id));
});
scenario('server audio relay can be disabled explicitly', f => {
  const host = f.client('host'); create(host); const before = f.sent.length;
  const previous = process.env.WATCH_ROOM_VOICE_RELAY;
  process.env.WATCH_ROOM_VOICE_RELAY = 'false';
  try {
    host.call('voice:audio-chunk', { audioData: [1, 2], sampleRate: 16000 });
    assert.equal(f.sent.length, before);
  } finally {
    if (previous === undefined) delete process.env.WATCH_ROOM_VOICE_RELAY;
    else process.env.WATCH_ROOM_VOICE_RELAY = previous;
  }
});
scenario('legal initial 7-peer signaling burst does not disconnect a room host', f => {
  const host = f.client('host'); const room = create(host);
  for (let i = 0; i < 7; i++) {
    const guest = f.client(`g${i}`); guest.call('room:join', { roomId: room.id });
    host.packet('voice:offer', { targetUserId: guest.id, offer: { type: 'offer', sdp: 's'.repeat(14000) } });
    for (let c = 0; c < 4; c++) host.packet('voice:ice', { targetUserId: guest.id, candidate: { candidate: 'candidate valid' } });
  }
  assert(f.server.socketToRoom.has(host.id));
  assert.equal(f.sent.filter(x => x.event === 'voice:offer').length, 7);
});
scenario('binary relay admits at most two simultaneous speakers and releases leaving slot', f => {
  const host = f.client('host'); const room = create(host);
  const a = f.client('a'); const b = f.client('b');
  for (const c of [a, b]) c.call('room:join', { roomId: room.id });
  const frame = { audioData: Buffer.alloc(2048), sampleRate: 16000 };
  host.packet('voice:audio-chunk', frame); a.packet('voice:audio-chunk', frame);
  const count = () => f.sent.filter(x => x.event === 'voice:audio-chunk').length;
  assert.equal(count(), 2);
  b.packet('voice:audio-chunk', frame); assert.equal(count(), 2);
  assert(f.sent.some(x => x.event === 'voice:relay-unavailable'));
  a.call('room:leave'); assert(!f.server.relaySpeakers.has(a.id));
  b.packet('voice:audio-chunk', frame); assert.equal(count(), 3);
});

test('real Socket.IO adapter releases guest room subscriptions on disband', async t => {
  const { createServer } = require('node:http');
  const { Server } = require('socket.io');
  const { io: connect } = require('socket.io-client');
  const http = createServer(); const io = new Server(http); const clients = [];
  io.use((socket, next) => { socket.data.account = socket.handshake.auth.name; socket.data.enhanced = true; next(); });
  const server = new WatchRoomServer(io);
  t.after(async () => {
    clients.forEach(c => c.disconnect());
    await new Promise(resolve => io.close(resolve));
    server.destroy();
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${http.address().port}`;
  const client = async name => {
    const socket = connect(origin, { auth: { name }, transports: ['websocket'], reconnection: false });
    clients.push(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return socket;
  };
  const host = await client('host'); const guest = await client('guest');
  const request = (socket, event, data) => new Promise((resolve, reject) => socket.timeout(2000).emit(event, data, (err, response) => err ? reject(err) : resolve(response)));
  const created = await request(host, 'room:create', { name: 'real adapter' });
  const joined = await request(guest, 'room:join', { roomId: created.room.id });
  assert(joined.success); assert(io.sockets.sockets.get(guest.id).rooms.has(created.room.id));
  host.emit('room:leave');
  await new Promise((resolve, reject) => host.timeout(2000).emit('room:list', err => err ? reject(err) : resolve()));
  assert(!io.sockets.adapter.rooms.has(created.room.id));
  assert(!io.sockets.sockets.get(guest.id).rooms.has(created.room.id));
  assert.equal(server.socketToRoom.size, 0);
});
