import { createProgressiveSourceTester } from '../progressive-source-test';

test('starts on the first success without waiting for a slow source and keeps reporting speeds', async () => {
  let finishSlow!: (result: number) => void;
  const onFirst = jest.fn();
  const onResult = jest.fn();
  const probe = createProgressiveSourceTester(
    (source: string) =>
      source === 'slow'
        ? new Promise<number>((resolve) => {
            finishSlow = resolve;
          })
        : Promise.resolve(2),
    onResult,
    onFirst,
    () => false
  );
  const slow = probe('slow');
  await probe('fast');
  expect(onFirst).toHaveBeenCalledWith('fast');
  expect(onResult).toHaveBeenCalledTimes(1);
  finishSlow(1);
  await slow;
  expect(onResult).toHaveBeenCalledTimes(2);
  expect(onFirst).toHaveBeenCalledTimes(1);
});

test('failed sources and cancelled late results never select a source', async () => {
  const first = jest.fn();
  const result = jest.fn();
  const failed = createProgressiveSourceTester(
    async () => {
      throw new Error('offline');
    },
    result,
    first,
    () => false
  );
  await failed('bad');
  const cancelled = createProgressiveSourceTester(
    async () => 1,
    result,
    first,
    () => true
  );
  await cancelled('late');
  expect(first).not.toHaveBeenCalled();
  expect(result).not.toHaveBeenCalled();
});
