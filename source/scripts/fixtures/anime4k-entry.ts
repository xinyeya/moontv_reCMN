import Artplayer from 'artplayer';

import { anime4kPlugin } from '../../src/lib/anime4k-plugin';
import { lockWatchRoomPlayer } from '../../src/lib/watch-room-player-controls';

declare global {
  interface Window {
    qa?: {
      art: Artplayer;
      plugin: ReturnType<typeof anime4kPlugin>;
      lock: () => () => void;
    };
  }
}

const art = new Artplayer({
  container: '#player',
  url: '',
  muted: true,
  setting: true,
  plugins: [anime4kPlugin],
});
const source = document.createElement('canvas');
source.width = 160;
source.height = 90;
const ctx = source.getContext('2d');
if (!ctx) throw new Error('2D canvas unavailable');
let tick = 0;
const timer = setInterval(() => {
  ctx.fillStyle = '#202838';
  ctx.fillRect(0, 0, 160, 90);
  ctx.fillStyle = '#ff9966';
  ctx.fillRect(tick++ % 100, 10, 40, 40);
  ctx.fillStyle = 'white';
  ctx.fillText('Anime4K QA', 20, 70);
}, 50);
const stream = source.captureStream(20);
art.video.srcObject = stream;
art.video.play().then(() => {
  window.qa = {
    art,
    plugin: (
      art.plugins as unknown as { anime4k: ReturnType<typeof anime4kPlugin> }
    ).anime4k,
    lock: () => lockWatchRoomPlayer(art.template.$player),
  };
});
art.on('destroy', () => {
  clearInterval(timer);
  stream.getTracks().forEach((track) => track.stop());
});
