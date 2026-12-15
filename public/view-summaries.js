(() => {
  const counters = Array.from(document.querySelectorAll('[data-article-view-summary]'));
  if (!counters.length) return;
  let started = false;

  async function read(ids) {
    try {
      // Lists and recommendations can only read stored totals.
      const response = await fetch('/api/views?ids=' + ids.map(encodeURIComponent).join(','), {
        method:'GET', cache:'no-store', signal:AbortSignal.timeout(8000)
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!data.ready) return;
      counters.forEach(node => {
        const views = data.totals?.[node.dataset.articleViewSummary];
        if (!Number.isSafeInteger(views) || views < 0) return;
        node.textContent = `${views.toLocaleString('en-US')} ${views === 1 ? 'view' : 'views'}`;
        node.title = 'New views count after 5 visible seconds, once per browser every 30 minutes.';
        node.hidden = false;
      });
    } catch {
      // Keep the article links usable if the counter service is unavailable.
    }
  }

  function start() {
    if (started || document.visibilityState !== 'visible' || document.prerendering) return;
    started = true;
    const ids = [...new Set(counters.map(node => node.dataset.articleViewSummary))];
    for (let i = 0; i < ids.length; i += 20) read(ids.slice(i, i + 20));
  }
  document.addEventListener('visibilitychange', start);
  document.addEventListener('prerenderingchange', start);
  window.addEventListener('pageshow', event => {
    if (event.persisted) started = false;
    start();
  });
  start();
})();
