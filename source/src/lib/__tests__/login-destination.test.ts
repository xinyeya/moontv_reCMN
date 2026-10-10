import { loginDestination } from '../login-destination';

test('defaults to enhanced mode and preserves playback query parameters', () => {
  expect(loginDestination(null, true)).toBe('/enhanced');
  expect(loginDestination('/play?source=demo&id=1', true)).toBe(
    '/enhanced/play?source=demo&id=1'
  );
});
test('preserves enhanced access restrictions and download/admin routes', () => {
  expect(loginDestination('/mine', false)).toBe('/mine');
  expect(loginDestination('/tv', true)).toBe('/tv');
  expect(loginDestination('/admin', true)).toBe('/admin');
  expect(loginDestination('/enhanced/settings', true)).toBe(
    '/enhanced/settings'
  );
});
test('rejects external and backslash return URLs', () => {
  expect(loginDestination('//example.com', true)).toBe('/enhanced');
  expect(loginDestination('/\\example.com', false)).toBe('/');
});
