const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { escapeText, pages, articlePath } = require('../scripts/site-utils.cjs');
const root = path.resolve(__dirname, '..');
execFileSync(process.execPath, ['scripts/build.cjs'], { cwd: root });
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const articles = fs.readdirSync(path.join(root, 'content/articles')).map(name => JSON.parse(read(`content/articles/${name}`)));
const paths = [...read('dist/sitemap.xml').matchAll(/<loc>https:\/\/themarginsjournals.com([^<]+)<\/loc>/g)].map(match => match[1]);
const output = url => read(`dist${url}index.html`);

test('each URL contains its own complete HTML and all local links resolve', () => {
  for (const url of paths) {
    const html = output(url);
    assert.equal((html.match(/data-mj-page=/g) || []).length, 1, url);
    assert.ok(!html.includes('id="mj-article-data"'), url);
    assert.match(html, new RegExp(`rel="canonical" href="https://themarginsjournals.com${url}"`));
    assert.match(html, /src="\/newsletter-client\.js" defer/);
    assert.ok(!/href="#\//.test(html), url);
    for (const match of html.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g)) {
      const target = path.join(root, 'dist', match[1]);
      assert.ok(fs.existsSync(target), `${url} links to missing ${match[1]}`);
    }
  }
});

test('article bodies and citations are present without JavaScript', () => {
  for (const article of articles) {
    const html = output(articlePath(article));
    assert.ok(html.includes(`<h1>${escapeText(article.displayTitle || article.title)}</h1>`));
    if (article.deck) assert.ok(html.includes(escapeText(article.deck)));
    for (const block of article.content) {
      for (const key of ['text', 'number', 'label', 'attribution', 'caption', 'source', 'alt']) {
        if (block[key]) assert.ok(html.includes(escapeText(block[key])), `${article.id}: missing ${key}`);
      }
    }
    for (const citation of article.citations) assert.ok(html.includes(escapeText(citation.text)));
    if (article.award) assert.ok(html.includes(escapeText(article.award)));
    assert.ok(!html.includes('class="md-update-note"'));
    for (const other of articles.filter(a => a.id !== article.id)) {
      assert.ok(!html.includes(escapeText(other.content.find(b => b.type === 'paragraph').text)));
    }
  }
  const water = output('/articles/tehg-uv-water-access/');
  assert.match(water, /youtube\.com\/embed\/mozEaIGmTiw/);
  assert.match(water, /TEHG-UV schematic/);
});

test('legacy bookmarks reach the matching page, ordinary anchors stay on the page', () => {
  const html = output('/');
  const map = html.match(/id="legacy-routes" type="application\/json">([^<]+)</)[1];
  const code = read('public/legacy-routes.js');
  for (const [hash, expected] of [
    ['#/reporting/sand-cartels-southeast-asia', '/articles/sand-cartels-southeast-asia/?ref=test'],
    ['#housing', '/projects/?ref=test'], ['#/housing/', '/projects/?ref=test'],
    ['#water', '/projects/water/?ref=test'], ['#/', '/?ref=test'],
    ['#laboratory-video', null], ['#/https://example.com', null], ['#unknown', null]
  ]) {
    let destination = null;
    vm.runInNewContext(code, {
      window: { location: { hash, search: '?ref=test', replace: url => { destination = url; } } },
      document: { getElementById: () => ({ textContent: map }) }
    });
    assert.equal(destination, expected);
  }
});

test('unknown URLs are not rewritten to the home page', () => {
  const config = JSON.parse(read('vercel.json'));
  assert.equal(config.rewrites, undefined);
  assert.match(read('dist/404.html'), /Page not found/);
  const feed = read('dist/feed.xml');
  for (const article of articles) {
    assert.ok(feed.includes(`https://themarginsjournals.com${articlePath(article)}`));
    assert.ok(feed.includes(`urn:the-margins:article:${article.id}`));
  }
});

test('Journal has one lead and six stories, Articles lists the same sequence in one column', () => {
  const {JSDOM} = require('jsdom');
  const {sortArticles} = require('../scripts/article-dates.cjs');
  const ordered = sortArticles(articles);
  for (const [url,layout,expected] of [['/','magazine',ordered.slice(0,7)],['/articles/','index',ordered]]) {
    const {window} = new JSDOM(output(url), {url:'https://example.com'+url, runScripts:'outside-only'});
    const doc = window.document;
    window.localStorage.setItem('margins:article-layout', layout === 'index' ? 'magazine' : 'index');
    window.eval(read('public/site.js'));
    if (url === '/articles/') window.eval(read('public/journal.js'));
    const list = doc.querySelector('.md-article-list');
    assert.equal(list.dataset.layout, layout);
    assert.equal(list.querySelectorAll('.md-first').length, url === '/' ? 1 : 0);
    assert.deepEqual([...list.querySelectorAll('h2 a')].map(a => a.getAttribute('href')), expected.map(articlePath));
    assert.equal(doc.querySelectorAll('.md-article-list').length, 1);
    assert.equal(doc.querySelectorAll('.md-place,.md-layout,.md-browse,[data-section],[data-save],.md-filter-buttons').length, 0);
    assert.equal(doc.querySelectorAll('.md-entry-date time + time').length, 2);
    assert.deepEqual([...list.querySelectorAll('[data-article-view-summary]')].map(el => el.dataset.articleViewSummary), expected.map(a => a.id));
    assert.ok(doc.querySelector('script[src^="/view-summaries.js"]'));
    assert.equal(doc.querySelector('script[src^="/article-views.js"]'), null);
    assert.ok(doc.querySelector('.mj-nav a[aria-current][href="'+url+'"]'));
    window.close();
  }
});

test('a writer link opens only their articles in publication order, unknown authors leave the list intact', () => {
  const {JSDOM} = require('jsdom');
  for (const author of ['Xuanyi Zhu','Xingtong Zou','unknown writer']) {
    const {window} = new JSDOM(output('/articles/'), {url:'https://example.com/articles/?author='+encodeURIComponent(author),runScripts:'outside-only'});
    const doc = window.document;
    const entries = [...doc.querySelectorAll('.md-entry')];
    const matches = entries.filter(entry => entry.querySelector('[data-writer="'+author+'"]'));
    window.eval(read('public/journal.js'));
    assert.deepEqual([...doc.querySelectorAll('.md-entry:not([hidden])')], matches.length ? matches : entries);
    assert.equal(doc.querySelector('[data-back-to-directory]').hidden, !matches.length);
    assert.equal(doc.querySelector('h1').textContent, matches.length ? 'Articles by '+author : 'Articles');
    window.close();
  }
});

test('only articles have a reader counter and use the timed visit script', () => {
  for (const article of articles) {
    const page = output(articlePath(article));
    assert.equal((page.match(/data-article-views=/g) || []).length, 1);
    assert.ok(page.includes('data-article-views="'+article.id+'"'));
    assert.match(page, /src="\/article-views\.js\?/);
  }
  assert.doesNotMatch(output('/field-notes/'), /data-article-view|article-views\.js|view-summaries\.js|community-views/);
});

test('Journal features only the water project and keeps the fire coverage distinct from housing navigation', () => {
  const journal = output('/');
  assert.doesNotMatch(journal, /href="\/projects\/housing\/"|Explore the housing project|md-housing-feature/i);
  assert.match(journal, /href="\/projects\/water\/"/);
  assert.match(journal, /href="\/projects\/"/);
  assert.match(output('/articles/after-wang-fuk-court/'), /Finding a place to live after the Wang Fuk Court fire/);
});

test('retired housing project leaves no public page, project description or inbound links', () => {
  const retired = /href="\/projects\/housing\/?["#?]|data-mj-view="housing"|Read the housing (navigation )?notes|rental-search records|projects on housing|explore the housing project/i;
  assert.ok(!fs.existsSync(path.join(root,'dist/projects/housing/index.html')));
  assert.ok(!paths.includes('/projects/housing/'));
  for (const url of paths) assert.doesNotMatch(output(url), retired, url);
  for (const url of ['/about/', '/projects/', '/projects/water/']) {
    const text = output(url).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<[^>]*>/g,' ');
    assert.doesNotMatch(text, /housing|rental.search|finding a place to live/i);
    assert.match(text, /water/i);
  }
  const config = JSON.parse(read('vercel.json'));
  for (const oldPath of ['/housing','/projects/housing']) {
    // Vercel normalizes a URL before checking custom redirects.
    const source = config.trailingSlash ? oldPath + '/' : oldPath;
    const redirect = config.redirects.find(route => route.source === source);
    assert.equal(redirect.destination, '/projects/');
    assert.equal(redirect.permanent, true);
  }
  assert.ok(paths.includes('/articles/after-cws-orange-county/'));
  assert.match(output('/projects/'), /href="\/projects\/water\/"/);
});

test('Notes keep their composer and complete signed photos without social controls', () => {
  const {JSDOM} = require('jsdom');
  const {window} = new JSDOM(output('/field-notes/'));
  const doc = window.document;
  const notes = fs.readdirSync(path.join(root,'content/field-notes')).filter(name => name.endsWith('.json'));
  assert.equal(doc.querySelectorAll('#community-feed article[data-note-id]').length, notes.length);
  assert.ok(doc.querySelector('#share-a-note [data-note-composer]'));
  assert.equal(doc.querySelector('[data-note-interactions],.community-actions,.community-comment-panel'),null);
  assert.doesNotMatch(doc.querySelector('#community-feed').textContent,/\b(likes?|comments?|\d+ views?)\b/i);
  const cws = doc.getElementById('2026-08-cws-farewell');
  assert.match(cws.textContent, /Thank you for the past year\./);
  assert.match(cws.querySelector('img').src, /cws-closure-email\.png$/);
  assert.ok(output('/').includes('cws-welcoming-discussion.jpg'));
  window.close();
});

test('Writers cards show only the avatar, name and role of each member', () => {
  const {JSDOM} = require('jsdom');
  const {window} = new JSDOM(output('/about/'));
  const members = JSON.parse(read('content/members.json'));
  const cards = window.document.querySelectorAll('#members .md-member');
  assert.equal(cards.length, members.length);
  for (const [index, member] of members.entries()) {
    const card = cards[index];
    assert.equal(card.id, 'member-' + member.id);
    assert.ok(card.querySelector('.md-member-avatar'));
    assert.equal(card.querySelector('h3').textContent, member.name);
    assert.equal(card.querySelector('.md-member-role').textContent, member.role);
    assert.equal(card.querySelector('a, .md-member-work, .md-member-username'), null);
    assert.equal(card.querySelector('.md-member-info').textContent.trim().replace(/\s+/g, ' '), member.name + ' ' + member.role);
  }
  window.close();
});

test('credited photos on Journal, About and story pages link to matching notes and authors', () => {
  const {JSDOM} = require('jsdom');
  const page = url => new JSDOM(output(url), {url:'https://themarginsjournals.com' + url}).window;
  const notes = page('/field-notes/');
  const about = page('/about/');
  for (const author of notes.document.querySelectorAll('.md-note-meta a[href^="/about/#member-"]')) {
    const card = about.document.getElementById(author.hash.slice(1));
    assert.equal(card.querySelector('h3').textContent, author.textContent);
  }
  assert.equal(about.document.querySelectorAll('.md-tuas img').length,2);
  for (const url of ['/', ...articles.map(articlePath)]) {
    const window = page(url);
    const doc = window.document;
    const links = doc.querySelectorAll('.md-contributors a,.md-note-preview h3 a');
    if (url === '/' || url === '/articles/after-wang-fuk-court/') assert.equal(links.length,3);
    if (url === '/articles/after-cws-orange-county/') assert.equal(links.length,1);
    for (const link of links) {
      const origin = link.closest('.md-note-preview') || link;
      const target = notes.document.getElementById(link.hash.slice(1));
      assert.ok(target);
      for (const author of target.querySelectorAll('header .md-note-meta a')) {
        assert.ok(origin.textContent.includes(author.textContent),url);
      }
      assert.equal(origin.querySelector('time').dateTime,target.querySelector('time').dateTime);
      assert.ok([...target.querySelectorAll('img')].some(img => img.src === origin.querySelector('img').src));
    }
    window.close();
  }
  notes.close(); about.close();
});
