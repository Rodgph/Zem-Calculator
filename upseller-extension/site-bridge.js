(() => {
  const PING_TYPE = 'zem-extension-ping';
  const STATUS_TYPE = 'zem-extension-status';

  window.addEventListener('message', event => {
    if (
      event.source !== window
      || event.origin !== window.location.origin
      || event.data?.type !== PING_TYPE
      || typeof event.data.nonce !== 'string'
    ) {
      return;
    }

    window.postMessage({
      type: STATUS_TYPE,
      nonce: event.data.nonce,
      version: chrome.runtime.getManifest().version,
    }, window.location.origin);
  });
})();
