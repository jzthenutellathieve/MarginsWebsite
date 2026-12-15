const fs = require('node:fs');
const path = require('node:path');
const { escapeText, pages, articlePath } = require('./site-utils.cjs');
const { renderArticle } = require('./render-article.cjs');
const { schemaAuthors } = require('./article-authors.cjs');
const { schemaDates } = require('./article-dates.cjs');
const { contributeUrl, joinUrl, renderNotes, renderMembers, renderNotePreview, renderTuasPhotos, relatedNotes } = require('./field-notes.cjs');
const { prepareNoteMedia } = require('./prepare-note-media.cjs');
const { estimateReadingTime } = require('./reading-time.cjs');
const { renderHome, collectionPages, readNext } = require('./editorial.cjs');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const assetVersion = name => require('node:crypto').createHash('sha256').update(read('public/'+name)).digest('hex').slice(0,10);
const communityAssets = {css:assetVersion('community.css'),js:assetVersion('community.js')};
const journalAssets = {css:assetVersion('site.css'),js:assetVersion('site.js'),browse:assetVersion('journal.js'),
  views:assetVersion('article-views.js'),summaries:assetVersion('view-summaries.js')};
const config = JSON.parse(read('content/site.json'));
const assets = JSON.parse(read('content/assets.json'));
const imageLayouts = JSON.parse(read('content/image-layouts.json'));
const articles = fs.readdirSync(path.join(root, 'content/articles')).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(read(`content/articles/${name}`)));
const members = JSON.parse(read('content/members.json'));
const fieldNotes = fs.readdirSync(path.join(root, 'content/field-notes')).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(read(`content/field-notes/${name}`))).sort((a, b) => b.date.localeCompare(a.date));
const snippets = Object.fromEntries(['header', 'footer', 'newsletter', 'collaboration', 'device-figure', 'device-video']
  .map(name => [name, read(`templates/${name}.html`)]));
const description = 'The Margins publishes reporting, photographs and personal accounts of displacement, alongside research on water treatment without grid electricity.';
const accountLabels = '<span class="account-labels"><span data-account-label="guest">Log in / Sign up</span><span data-account-label="member">My profile</span><span data-account-label="pending"><span class="md-sr-only">Account</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="3.5"/><path d="M4 21c0-5 3.5-7.5 8-7.5s8 2.5 8 7.5"/></svg></span></span>';
const legacyRoutes = Object.fromEntries(Object.entries(pages).map(([name, page]) => [name, page.path]));
legacyRoutes[''] = '/';
legacyRoutes.housing = pages.solutions.path;
const seen = new Set();
for (const article of articles) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.id) || seen.has(article.id)) throw new Error('Invalid or duplicate article id');
  seen.add(article.id);
  const layout = imageLayouts[article.id];
  if (layout) {
    const photos = new Map(article.content.filter(block => block.type === 'image').map(photo => [photo.src, photo]));
    const paragraphTotal = article.content.filter(block => block.type === 'paragraph').length;
    if (layout.length !== photos.size || new Set(layout.map(item => item.src)).size !== photos.size ||
        layout.some((item, i) => !photos.has(item.src) || !Number.isInteger(item.afterParagraphs) ||
          item.afterParagraphs < 0 || item.afterParagraphs > paragraphTotal ||
          (i > 0 && item.afterParagraphs < layout[i - 1].afterParagraphs))) throw new Error('Invalid image layout for '+article.id);
    const imagesAt = count => layout.filter(item => item.afterParagraphs === count)
      .map(item => ({...photos.get(item.src), eager: item === layout[0]}));
    let paragraphs = 0;
    const content = imagesAt(0);
    for (const block of article.content.filter(block => block.type !== 'image')) {
      content.push(block);
      if (block.type === 'paragraph') content.push(...imagesAt(++paragraphs));
    }
    article.content = content;
    article.thumbnail = article.thumbnail || layout[0]?.src;
  }
  article.readTime = estimateReadingTime(renderArticle(article, snippets, assets), article.reportingNote, article.readingTimeExtraMinutes || 0).label;
  legacyRoutes[`reporting/${article.id}`] = articlePath(article);
}
function hydrateCommunity(html) {
  return html.replace('{{fieldNotes}}', () => renderNotes(fieldNotes, members))
    .replaceAll('{{accountLabels}}', accountLabels)
    .replace('{{members}}', () => renderMembers(members, fieldNotes, articles))
    .replace('{{tuasPhotos}}', () => renderTuasPhotos(fieldNotes, members))
    .replace('{{fieldNotePreview}}', () => renderNotePreview(fieldNotes, members))
    .replaceAll('{{contributeUrl}}', escapeText(contributeUrl))
    .replaceAll('{{joinUrl}}', escapeText(joinUrl));
}
function hydrateImages(html) {
  return html.replace(/<img\b[^>]*data-mj-asset="([^"]+)"[^>]*>/g, (tag, key) => {
    if (/\ssrc=/.test(tag)) return tag;
    const asset = assets[key];
    if (!asset) throw new Error(`Missing image ${key}`);
    return tag.slice(0, -1) + ` src="${escapeText(asset.src)}" width="${asset.width}" height="${asset.height}">`;
  });
}
function documentFor({ title, pathname, body, active, summary = description, article }) {
  const canonical = config.siteUrl + pathname;
  const header = snippets.header.replace(new RegExp(`data-mj-view="${active}"`, 'g'), '$& aria-current="page"')
    .replaceAll('{{accountLabels}}', accountLabels)
    .replaceAll('{{joinUrl}}', escapeText(joinUrl));
  const metadata = article ? `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Article', headline: article.title,
    description: summary, mainEntityOfPage: canonical,
    author: schemaAuthors(article),
    ...schemaDates(article),
    publisher: { '@type': 'Organization', name: 'The Margins' }
  }).replace(/</g, '\\u003c')}</script>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="only light">
<meta name="theme-color" content="#ffffff">
<meta name="referrer" content="strict-origin-when-cross-origin">
<script>document.documentElement.dataset.viewer='pending';try{const m=document.cookie.match(/(?:^|; *)__Host-margins-ui=(member|guest)(?:;|$)/);if(m)document.documentElement.dataset.viewer=m[1]}catch{}</script>
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-square-32.png">
<link rel="icon" type="image/svg+xml" sizes="any" href="/favicon-square.svg">
<title>${escapeText(title)}</title>
<meta name="description" content="${escapeText(summary)}">
<link rel="canonical" href="${escapeText(canonical)}">
<meta property="og:title" content="${escapeText(title)}">
<meta property="og:description" content="${escapeText(summary)}">
<meta property="og:url" content="${escapeText(canonical)}">
<meta property="og:type" content="${article ? 'article' : 'website'}">
${article && article.content.find(b => b.type === 'image') ? `<meta property="og:image" content="${config.siteUrl}${assets[article.content.find(b => b.type === 'image').src].src}">` : ''}
<link rel="alternate" type="application/rss+xml" title="The Margins — new articles" href="/feed.xml">
<link rel="preload" href="/fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css?v=${journalAssets.css}">
<link rel="stylesheet" href="/community.css?v=${communityAssets.css}">
${pathname === '/account/' ? '<meta name="robots" content="noindex">' : ''}
${metadata}
<script id="legacy-routes" type="application/json">${JSON.stringify(legacyRoutes)}</script>
<script src="/legacy-routes.js"></script>
</head>
<body id="top">
<div id="margins-water-reviewed">
${header}
<main id="main-content">${hydrateImages(hydrateCommunity(body))}</main>
${snippets.newsletter}
${snippets.footer}
<div class="mj-announcement" aria-live="polite" data-mj-announcement></div>
</div>
<script src="/site.js?v=${journalAssets.js}" defer></script>
${pathname === '/articles/' ? `<script src="/journal.js?v=${journalAssets.browse}" defer></script>` : ''}
<script src="/newsletter-client.js" defer></script>
<script src="/community.js?v=${communityAssets.js}" defer></script>
${article ? `<script src="/article-views.js?v=${journalAssets.views}" defer></script>` : ''}
${body.includes('data-article-view-summary=') ? `<script src="/view-summaries.js?v=${journalAssets.summaries}" defer></script>` : ''}
</body>
</html>
`;
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
fs.cpSync(path.join(root, 'images'), path.join(out, 'images'), { recursive: true });
prepareNoteMedia(fieldNotes, out);
fs.copyFileSync(path.join(root, 'newsletter-client.js'), path.join(out, 'newsletter-client.js'));
for (const [name, page] of Object.entries(pages)) {
  if (name === 'reporting' || name === 'archive') continue;
  const directory = path.join(out, page.path);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'index.html'), documentFor({
    title: page.title, pathname: page.path,
    body: name === 'home' ? renderHome(hydrateCommunity(read('content/pages/home.html')), articles, assets, snippets) : read(`content/pages/${name}.html`),
    active: page.parent || name
  }));
}
const collections = collectionPages(articles, {reporting:read('content/pages/reporting.html'), archive:read('content/pages/archive.html')}, assets);
for (const page of collections) {
  const directory = path.join(out, page.pathname);
  fs.mkdirSync(directory, {recursive:true});
  fs.writeFileSync(path.join(directory,'index.html'), documentFor(page));
}
for (const article of articles) {
  const pathname = articlePath(article);
  const directory = path.join(out, pathname);
  fs.mkdirSync(directory, { recursive: true });
  const back = '<a class="mj-back md-nav-link" href="/articles/">← Back to Articles</a>';
  const body = `<section class="mj-reader" data-mj-page="reader" aria-label="Article"><div class="md-reading-progress" data-mj-reading-progress aria-hidden="true"></div>${back}<article data-mj-reader-content>${renderArticle(article, snippets, assets)}</article>${relatedNotes(article, fieldNotes, members) || readNext(article, articles, assets)}</section>`;
  fs.writeFileSync(path.join(directory, 'index.html'), documentFor({
    title: `${article.title} | The Margins`, pathname, body, active: 'reporting', summary: article.excerpt || article.subtitle, article
  }));
}
const locations = [...new Set([...Object.values(pages).map(page => page.path), ...articles.map(articlePath), ...collections.map(page => page.pathname)])];
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locations.map(url => `  <url><loc>${escapeText(config.siteUrl + url)}</loc></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
fs.copyFileSync(path.join(root, 'feed.xml'), path.join(out, 'feed.xml'));
fs.writeFileSync(path.join(out, '404.html'), documentFor({
  title: 'Page not found | The Margins', pathname: '/404.html', active: '',
  body: '<section class="md-prose"><h1>Page not found</h1><p>This page could not be found. <a href="/articles/">Browse the articles</a> or <a href="/">return to the journal</a>.</p></section>'
}).replace('<meta name="description"', '<meta name="robots" content="noindex"><meta name="description"'));
console.log(`Built ${locations.length} independent pages, shared assets, sitemap, RSS and 404 page.`);
