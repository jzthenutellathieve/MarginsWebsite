const {escapeText: e, articlePath} = require('./site-utils.cjs');
const {articleAuthors} = require('./article-authors.cjs');
const members = require('../content/members.json');
const {siteUrl} = require('../content/site.json');

// These IDs identify credited contributors in the public contributor directory only.
const contributors = new Map([
  ['Xingtong Zou', 'jerry-zou'], ['Xuanyi Zhu', 'billie-zhu'], ['Steven Ho', 'steven-h'],
  ['Jason Jin', 'jason'], ['Michael Yiu', 'mikkl-yiu']
].map(([name, id]) => [name, members.find(member => member.id === id && member.name === name)]));

const contributorFor = name => contributors.get(name);

function face(name) {
  const member = contributorFor(name);
  if (member?.avatar) return `<img alt="" width="34" height="34" src="${e(member.avatar)}">`;
  return `<span class="md-initial" style="background-color:${e(member?.avatarColor || '#596863')}">${e(name[0])}</span>`;
}

function postInfo(article, dateline, readerTitle) {
  const authors = articleAuthors(article).map(author => author.name);
  const links = authors.map(name => `<a data-writer="${e(name)}" href="/articles/?author=${encodeURIComponent(name)}">${e(name)}</a>`).join(' &amp; ');
  const url = siteUrl + articlePath(article);
  const subject = readerTitle && encodeURIComponent(readerTitle + ' — The Margins');
  return `<div class="md-postline${readerTitle ? ' mj-reader-meta' : ''}" data-post-id="${e(article.id)}">
    <span class="md-faces" aria-hidden="true">${authors.map(face).join('')}</span>
    <div class="md-postdetails">
      <p class="md-entry-author">${links}${readerTitle ? ` <span class="md-reading-time">${e(article.readTime)} read<span data-article-views="${e(article.id)}" hidden></span></span>` : ''}</p>
      ${dateline ? `<p class="md-entry-date">${dateline}</p>` : ''}
    </div>
    ${readerTitle ? `<a class="md-share" href="mailto:?subject=${subject}&amp;body=${encodeURIComponent(url)}" aria-label="Share article by email">Email</a>` : ''}
  </div>`;
}
module.exports = {postInfo, contributorFor};
