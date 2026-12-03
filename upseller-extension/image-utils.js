(() => {
  async function withRetry(operation, onRetry, maxRetries = 1) {
    let attempt = 0;
    while (true) {
      try {
        return await operation(attempt + 1);
      } catch (error) {
        attempt += 1;
        if (attempt > maxRetries || error?.name === 'AbortError') throw error;
        if (typeof onRetry === 'function') await onRetry(error, attempt + 1);
      }
    }
  }

  const api = { withRetry };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.ZemImageUtils = api;
  }
})();
