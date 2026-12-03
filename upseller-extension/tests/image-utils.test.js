const test = require('node:test');
const assert = require('node:assert/strict');
const { withRetry } = require('../image-utils.js');

test('retries a failed image operation once and returns the successful result', async () => {
  let calls = 0;
  const attempts = [];
  const result = await withRetry(async attempt => {
    calls += 1;
    attempts.push(attempt);
    if (calls === 1) throw new Error('temporary failure');
    return 'image-url';
  });

  assert.equal(result, 'image-url');
  assert.deepEqual(attempts, [1, 2]);
});

test('reports the retry before starting it', async () => {
  const retries = [];
  await withRetry(
    async attempt => {
      if (attempt === 1) throw new Error('temporary failure');
      return true;
    },
    (error, nextAttempt) => retries.push([error.message, nextAttempt]),
  );

  assert.deepEqual(retries, [['temporary failure', 2]]);
});

test('does not retry aborted image requests', async () => {
  let calls = 0;
  const abortError = new Error('aborted');
  abortError.name = 'AbortError';

  await assert.rejects(withRetry(async () => {
    calls += 1;
    throw abortError;
  }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('surfaces the error after the retry also fails', async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => {
    calls += 1;
    throw new Error('blocked');
  }), { message: 'blocked' });
  assert.equal(calls, 2);
});
