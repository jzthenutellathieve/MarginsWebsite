const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { renderBibliography } = require('../scripts/bibliography.cjs');

const dir = path.join(__dirname, '../content/articles');
const articles = fs.readdirSync(dir).filter(f => f.endsWith('.json'))
  .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));

test('numbered sources still match every paragraph and every original citation', () => {
  for (const article of articles) {
    const before = JSON.stringify(article);
    const { sourceRefs, bibliography } = renderBibliography(article);
    const blocks = article.content.filter(b => b.sources?.length);
    const doc = JSDOM.fragment(bibliography + blocks.map(sourceRefs).join(''));
    const entries = [...doc.querySelectorAll('ol li')];
    const links = [...doc.querySelectorAll('.md-source-refs')];
    assert.equal(entries.length, article.citations.length);
    assert.equal(links.length, blocks.length);
    const sources = article.citations.map(c => c.url).sort();
    assert.deepEqual(entries.map(li => li.querySelector('a:last-child').href).sort(), sources);
    entries.forEach((li, i) => {
      assert.equal(li.id, 'source-' + (i + 1));
      assert.equal(li.value, i + 1);
      const url = li.querySelector('a:last-child').href;
      assert.ok(li.textContent.startsWith(article.citations.find(c => c.url === url).text));
      if (article.id !== 'sand-cartels-southeast-asia') {
        for (const a of li.querySelectorAll('a')) assert.equal(a.textContent, a.href);
      }
    });
    for (const [i, block] of blocks.entries()) {
      const expected = block.sources.map(n => article.citations.find(c => c.num === n).url);
      const actual = [...links[i].querySelectorAll('a')];
      assert.deepEqual(actual.map(a => a.href).sort(), expected.sort());
      for (const a of actual) {
        const n = Number(a.textContent.slice(1, -1));
        assert.equal(a.getAttribute('aria-label'), 'Source ' + n);
        assert.equal(entries[n - 1].querySelector('a:last-child').href, a.href);
      }
    }
    assert.equal(JSON.stringify(article), before);
  }
});

test('public copies precede publishers and limited-access water papers come last', () => {
  const water = articles.find(a => a.id === 'tehg-uv-water-access');
  const doc = JSDOM.fragment(renderBibliography(water).bibliography);
  assert.equal(doc.querySelector('h2').textContent, 'Bibliography');
  const urls = [...doc.querySelectorAll('li')].map(li => [...li.querySelectorAll('a')].map(a => a.href));
  assert.deepEqual(urls.slice(-3).map(row => row.at(-1)), [
    'https://doi.org/10.1038/s44221-024-00226-5',
    'https://doi.org/10.1021/acsnano.5c13095',
    'https://doi.org/10.1038/s44359-025-00100-x'
  ]);
  assert.equal(urls.at(-3)[0], 'https://www.young-jun.kim/uploads/nwater_disinfection_2024.pdf');
  assert.equal(urls.find(row => row.includes('https://doi.org/10.3390/mi16030281'))[0],
    'https://pmc.ncbi.nlm.nih.gov/articles/PMC11946175/');
});

test('Sand Cartels retains its original links, order and heading', () => {
  const article = articles.find(a => a.id === 'sand-cartels-southeast-asia');
  const doc = JSDOM.fragment(renderBibliography(article).bibliography);
  assert.equal(doc.querySelector('h2').textContent, 'Sources');
  assert.deepEqual([...doc.querySelectorAll('li a')].map(a => [a.textContent, a.href]),
    article.citations.map(c => [c.text, c.url]));
  assert.equal(doc.querySelector('#source-3 a').href, 'https://www.sg101.gov.sg/infrastructure/case-studies/sand/');
});
