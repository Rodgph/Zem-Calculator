(() => {
  const PING_TYPE = 'zem-extension-ping';
  const STATUS_TYPE = 'zem-extension-status';
  const STORE_REQUEST_TYPE = 'zem-extension-stores-request';
  const STORE_RESPONSE_TYPE = 'zem-extension-stores-response';
  const OPEN_TABS_REQUEST_TYPE = 'zem-extension-open-tabs-request';
  const OPEN_TABS_RESPONSE_TYPE = 'zem-extension-open-tabs-response';

  function post(message) {
    window.postMessage(message, window.location.origin);
  }

  window.addEventListener('message', event => {
    if (
      event.source !== window
      || event.origin !== window.location.origin
      || typeof event.data?.nonce !== 'string'
    ) {
      return;
    }

    if (event.data.type === PING_TYPE) {
      post({
        type: STATUS_TYPE,
        nonce: event.data.nonce,
        version: chrome.runtime.getManifest().version,
      });
      return;
    }

    if (event.data.type === STORE_REQUEST_TYPE) {
      try {
        chrome.runtime.sendMessage({ type: 'zem-list-stores' }, response => {
          const error = chrome.runtime.lastError?.message
            || (typeof response?.error === 'string' ? response.error : '');
          post({
            type: STORE_RESPONSE_TYPE,
            nonce: event.data.nonce,
            stores: Array.isArray(response?.stores) ? response.stores : [],
            error,
          });
        });
      } catch (error) {
        post({
          type: STORE_RESPONSE_TYPE,
          nonce: event.data.nonce,
          stores: [],
          error: error.message || 'A extensão não está disponível.',
        });
      }
      return;
    }

    if (event.data.type !== OPEN_TABS_REQUEST_TYPE) return;

    try {
      chrome.runtime.sendMessage({
        type: 'zem-open-listing-tabs',
        stores: Array.isArray(event.data.stores) ? event.data.stores : [],
        listing: event.data.listing && typeof event.data.listing === 'object'
          ? event.data.listing
          : null,
      }, response => {
        const error = chrome.runtime.lastError?.message
          || (typeof response?.error === 'string' ? response.error : '');
        post({
          type: OPEN_TABS_RESPONSE_TYPE,
          nonce: event.data.nonce,
          opened: Number(response?.opened) || 0,
          error,
        });
      });
    } catch (error) {
      post({
        type: OPEN_TABS_RESPONSE_TYPE,
        nonce: event.data.nonce,
        opened: 0,
        error: error.message || 'A extensão não está disponível.',
      });
    }
  });
})();
