const KEY = 'maoying-local-subtitles';
export const LOCAL_SUBTITLE_EVENT = 'maoying-local-subtitles-changed';
export function localSubtitlesEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}
export function setLocalSubtitlesEnabled(enabled: boolean) {
  try {
    localStorage.setItem(KEY, String(enabled));
  } catch {
    /* Session use still works. */
  }
  window.dispatchEvent(
    new CustomEvent(LOCAL_SUBTITLE_EVENT, { detail: enabled })
  );
}
