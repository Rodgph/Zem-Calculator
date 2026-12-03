export async function buildImageCacheObjectPath(identity, imageUrls, cacheVersion = 'v1') {
  const identityMaterial = {
    version: cacheVersion,
    sku: identity.sku,
    slot: identity.slot,
  };
  if (cacheVersion === 'v1') {
    identityMaterial.reference = identity.referenceFingerprint || imageUrls;
  }
  const material = JSON.stringify(identityMaterial);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return `ai-listings/${cacheVersion}/${hash}.jpg`;
}

export async function readCachedImageWithTimeout(read, signal, timeoutMs = 3000) {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });

  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let rejectOnAbort;
  const aborted = new Promise((_, reject) => {
    rejectOnAbort = () => reject(new Error('Image cache lookup was aborted.'));
    if (controller.signal.aborted) rejectOnAbort();
    else controller.signal.addEventListener('abort', rejectOnAbort, { once: true });
  });

  try {
    const url = await Promise.race([
      Promise.resolve().then(() => read(controller.signal)),
      aborted,
    ]);
    return { url, warning: '' };
  } catch (error) {
    if (signal?.aborted || error?.status === 401 || error?.status === 403) throw error;
    return {
      url: null,
      warning: timedOut
        ? 'Image cache lookup timed out; generating a new image.'
        : `Image cache lookup failed; generating a new image. ${error?.message || ''}`.trim(),
    };
  } finally {
    clearTimeout(timeout);
    controller.signal.removeEventListener('abort', rejectOnAbort);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}
