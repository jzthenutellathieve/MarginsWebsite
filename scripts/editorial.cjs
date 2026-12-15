const { escapeText: e, articlePath } = require('./site-utils.cjs');
const { byline } = require('./article-authors.cjs');
const {postInfo} = require('./post-info.cjs');
const { isoDate, displayDate, displayIsoDate, updatedIsoDate, displayUpdatedDate, retrospectiveMonth, sortArticles } = require('./article-dates.cjs');
function datelineHtml(article) {
  const published = `<time datetime="${displayIsoDate(article)}">${e(displayDate(article))}</time>`;
  const updated = updatedIsoDate(article);
  return published + (updated ? ` · <time datetime="${updated}">${e(displayUpdatedDate(article))}</time>` : '');
}
const fill = (template, values) => template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
  if (!(key in values)) throw new Error(`Missing template value: ${key}`);
  return values[key];
});
const shortTitle = article => article.displayTitle || article.title;
const listingSummary = article => article.listingSummary || article.subtitle;
const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const photoBlocks = article => article.content.filter(block => block.type === 'image');
const cardPhoto = article => article.thumbnail ? {src:article.thumbnail, alt:article.thumbnailAlt || photoBlocks(article).find(p => p.src === article.thumbnail)?.alt || shortTitle(article), fit:article.thumbnailFit} : photoBlocks(article)[0];
function imageTag(photo, assets, eager = false) {
  const asset = assets[photo.src];
  if (!asset) throw new Error(`Missing photo: ${photo.src}`);
  return `<img${photo.fit === 'contain' ? ' class="md-photo-contain"' : ''} src="${e(asset.src)}" width="${asset.width}" height="${asset.height}" alt="${e(photo.alt)}" loading="${eager ? 'eager' : 'lazy'}"${eager ? ' fetchpriority="high"' : ''} decoding="async">`;
}
function summary(article) {
  return `<span data-article-view-summary="${e(article.id)}" hidden></span>`;
}
function renderHome(template, articles, assets, snippets) {
  const latest = sortArticles(articles).slice(0, 7);
  if (!latest.length) throw new Error('The journal needs a published article');
  return fill(template, {
    recent: latest.map((article, i) => articleEntry(article, assets, {front:true, first:i === 0})).join(''),
    video: snippets['device-video'], collaboration: snippets.collaboration
  });
}
function articleEntry(article, assets, {front = false, first}) {
  const photo = cardPhoto(article);
  const title = shortTitle(article);
  const date = datelineHtml(article);
  const note = (front && article.homeNoteText) || article.cardNote;
  const lead = front && first;
  return `<article class="md-entry${lead ? ' md-first' : ''}" data-mj-story>
    ${front ? '' : `<p class="md-entry-date">${date}</p>`}
    ${photo ? `<a class="md-entry-photo" href="${articlePath(article)}" tabindex="-1" aria-hidden="true">${imageTag(photo, assets, first)}</a>` : ''}
    <div class="md-entry-text">
      <h2><a class="md-title-link" href="${articlePath(article)}">${e(title)}</a></h2>
      ${article.deck ? `<p class="md-entry-deck">${e(article.deck)}</p>` : ''}
      ${front || !article.deck ? `<p class="md-entry-summary">${e(listingSummary(article))}</p>` : ''}
      ${note ? `<p class="md-story-note">${e(note)}</p>` : ''}
      <div class="md-entry-footer">
        ${postInfo(article, front ? date : '')}
        <p class="md-entry-info"><span>${e(article.readTime)} read</span>${summary(article)}</p>
      </div>
    </div>
  </article>`;
}
function listRow(article, assets) {
  const photo = cardPhoto(article);
  return `<article class="md-list-story" data-mj-story>
    ${photo ? `<a class="md-list-photo" href="${articlePath(article)}" tabindex="-1" aria-hidden="true">${imageTag(photo, assets)}</a>` : ''}
    <div class="md-list-copy">
    <h2><a class="md-title-link" href="${articlePath(article)}">${e(shortTitle(article))}</a></h2>
    ${article.deck ? `<p class="md-list-deck">${e(article.deck)}</p>` : ''}
    <p class="md-list-summary">${e(listingSummary(article))}</p>
    ${article.cardNote ? `<p class="md-story-note">${e(article.cardNote)}</p>` : ''}
    <p class="md-meta">${e(byline(article))} · ${datelineHtml(article)} · ${e(article.readTime)} read${summary(article)}</p></div>
    <a class="md-list-arrow" href="${articlePath(article)}" aria-label="Read ${e(shortTitle(article))}">↗</a></article>`;
}
const pagePath = (base, page) => page === 1 ? base : `${base}page/${page}/`;
function pagination(base, page, total, label = 'Article pages') {
  if (total <= 1) return '';
  const nearby = Array.from({length: total}, (_, i) => i + 1).filter(n => n === 1 || n === total || Math.abs(n - page) <= 1);
  let previous = 0;
  const numbers = nearby.map(n => { const gap = previous && n - previous > 1 ? '<span aria-hidden="true">…</span>' : ''; previous = n; return gap + `<a href="${pagePath(base, n)}"${n === page ? ' aria-current="page"' : ''} aria-label="Page ${n}">${n}</a>`; }).join('');
  return `<nav class="md-pagination" aria-label="${label}">${page > 1 ? `<a rel="prev" href="${pagePath(base, page - 1)}">← Previous</a>` : '<span></span>'}<div>${numbers}</div>${page < total ? `<a rel="next" href="${pagePath(base, page + 1)}">Next →</a>` : '<span></span>'}</nav>`;
}
function collectionPages(articles, templates, assets) {
  const ordered = sortArticles(articles);
  const results = [{pathname:'/articles/', title:'Articles | The Margins', active:'reporting', body:fill(templates.reporting, {
    heading:'Articles',
    articles:ordered.map((a, i) => articleEntry(a, assets, {first:i === 0})).join('')
  })}];
  const years = [...new Set(ordered.map(a => displayIsoDate(a).slice(0, 4)))];
  const archiveSize = 12;
  for (const year of ['', ...years]) {
    const matches = year ? ordered.filter(a => displayIsoDate(a).startsWith(year)) : ordered;
    const base = year ? `/archive/${year}/` : '/archive/';
    const total = Math.max(1, Math.ceil(matches.length / archiveSize));
    const navigation = ['', ...years].map(y => `<a href="${y ? `/archive/${y}/` : '/archive/'}"${year === y ? ' aria-current="page"' : ''}>${y || 'All years'}</a>`).join('');
    for (let page = 1; page <= total; page++) {
      let currentYear;
      const rows = matches.slice((page - 1) * archiveSize, page * archiveSize).map(article => {
        const y = displayIsoDate(article).slice(0, 4);
        const heading = y !== currentYear ? `<h2 class="md-archive-year">${y}</h2>` : '';
        currentYear = y;
        const dateLabel = retrospectiveMonth(article) ? displayDate(article) : article.date.replace(', ' + y, '');
        return `${heading}<article class="md-archive-row"><time datetime="${displayIsoDate(article)}">${e(dateLabel)}</time><div><h3><a class="md-title-link" href="${articlePath(article)}">${e(shortTitle(article))}</a></h3><p>${e(article.deck || listingSummary(article))}</p></div></article>`;
      }).join('');
      results.push({pathname: pagePath(base, page), title: `${year ? year + ' — ' : ''}Article archive${page > 1 ? ' — Page ' + page : ''} | The Margins`, active:'archive', body:fill(templates.archive, {years:navigation, articles:rows, pagination:pagination(base,page,total,'Archive pages')})});
    }
  }
  return results;
}
function searchIndex(articles, assets) {
  const pageSize = Math.max(1, articles.length);
  return {pageSize, articles:sortArticles(articles).map(a => ({id:a.id, url:articlePath(a), title:shortTitle(a), fullTitle:a.title, deck:a.deck || '', summary:listingSummary(a), cardNote:a.cardNote || '', tag:a.tag, format:retrospectiveMonth(a) ? a.tag : a.format || a.tag, region:a.region || a.tag, author:byline(a), date:displayDate(a), isoDate:displayIsoDate(a), readTime:a.readTime, photo:cardPhoto(a) ? {src:assets[cardPhoto(a).src].src, alt:cardPhoto(a).alt, fit:cardPhoto(a).fit} : null}))};
}
function readNext(article, articles, assets) {
  const others = sortArticles(articles).filter(a => a.id !== article.id).slice(0,2);
  return `<aside class="md-read-next" aria-labelledby="read-next-title"><div class="md-section-rule"><h2 id="read-next-title">Keep reading</h2><a href="/articles/">More articles →</a></div>${others.map(a => listRow(a,assets)).join('')}</aside>`;
}
module.exports = { fill, shortTitle, byline, isoDate, displayDate, datelineHtml, slug, sortArticles, renderHome, collectionPages, searchIndex, readNext, pagePath };
