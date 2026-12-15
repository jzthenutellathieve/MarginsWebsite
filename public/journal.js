(() => {
  // Only a linked byline narrows the directory. The default page is a single list.
  const author = new URLSearchParams(location.search).get('author');
  const directory = document.querySelector('[data-mj-collection]');
  if (!directory || !author) return;
  const entries = [...directory.querySelectorAll('.md-entry')];
  const matches = entries.filter(entry =>
    [...entry.querySelectorAll('[data-writer]')].some(link => link.dataset.writer === author));
  if (!matches.length) return;
  entries.forEach(entry => { entry.hidden = !matches.includes(entry); });
  directory.querySelector('h1').textContent = 'Articles by ' + author;
  directory.querySelector('[data-back-to-directory]').hidden = false;
})();
