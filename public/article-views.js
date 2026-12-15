(() => {
  const counter = document.querySelector('[data-article-views]');
  if (!counter) return;
  const visible = () => document.visibilityState === 'visible' && !document.prerendering;
  let generation = 0, active = false, complete = false, timer;

  async function visit(action, current, retry = false) {
    if (current !== generation || !visible()) return;
    try {
      const response = await fetch('/api/views', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:counter.dataset.articleViews, action}),
        cache:'no-store', signal:AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error('Views unavailable');
      const data = await response.json();
      if (current !== generation || !visible()) return;
      if (!data.ready || !Number.isSafeInteger(data.views) || data.views < 0) return;
      counter.textContent = `${data.views.toLocaleString('en-US')} ${data.views === 1 ? 'view' : 'views'}`;
      counter.title = 'New views count after 5 visible seconds, once per browser every 30 minutes.'
        + (data.historicalViews ? ' Includes ' + data.historicalViews.toLocaleString('en-US') + ' imported historical views.' : '');
      counter.hidden = false;
      if (data.waitMs > 0 && (action === 'start' || !retry)) {
        timer = window.setTimeout(() => visit('count', current, action === 'count'), data.waitMs);
      } else complete = true;
    } catch {
      if (!retry && current === generation && visible()) {
        timer = window.setTimeout(() => visit(action, current, true), 1000);
      }
    }
  }

  // Discard both pending timers and late responses on hide or navigation.
  function stop() {
    active = false;
    generation++;
    window.clearTimeout(timer);
  }
  function start() {
    if (!visible()) return stop();
    if (active || complete) return;
    active = true;
    visit('start', generation);
  }
  document.addEventListener('visibilitychange', start);
  document.addEventListener('prerenderingchange', start);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      stop();
      complete = false;
    }
    start();
  });
  start();
})();
