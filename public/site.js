(() => {
  const root = document.getElementById('margins-water-reviewed');
  if (!root) return;
  root.addEventListener('click', event => {
    const subscribe = event.target.closest('[data-mj-subscribe-open]');
    if (subscribe && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      root.querySelector('#mj-newsletter').scrollIntoView({ block: 'start' });
      root.querySelector('#mj-subscribe-email').focus({ preventScroll: true });
    }
  });

  const progress = root.querySelector('[data-mj-reading-progress]');
  const body = root.querySelector('.mj-reader-body');
  if (progress && body) {
    let pending = false;
    const measure = () => {
      const bounds = body.getBoundingClientRect();
      const distance = Math.max(1, bounds.height - window.innerHeight);
      const fraction = Math.min(1, Math.max(0, -bounds.top / distance));
      progress.style.transform = `scaleX(${fraction})`;
      pending = false;
    };
    const update = () => { if (!pending) { pending = true; requestAnimationFrame(measure); } };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    window.addEventListener('load', update);
    update();
  }

})();
