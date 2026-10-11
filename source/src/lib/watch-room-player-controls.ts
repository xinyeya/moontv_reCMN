// Block viewer input before Artplayer's handlers run. Remote sync still uses the player API.
export function lockWatchRoomPlayer(container: HTMLElement): () => void {
  container.dataset.watchGuest = 'true';
  const block = (event: Event) => {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  };
  const events = ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu'];
  events.forEach(name => container.addEventListener(name, block, { capture: true, passive: false }));
  const blockKey = (event: KeyboardEvent) => {
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    if (event.ctrlKey || event.metaKey) return;
    if ([' ', 'Spacebar', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'f', 'F', 'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaTrackNext', 'MediaTrackPrevious'].includes(event.key)) block(event);
  };
  document.addEventListener('keydown', blockKey, true);
  document.addEventListener('keyup', blockKey, true);
  return () => {
    delete container.dataset.watchGuest;
    events.forEach(name => container.removeEventListener(name, block, true));
    document.removeEventListener('keydown', blockKey, true);
    document.removeEventListener('keyup', blockKey, true);
  };
}
