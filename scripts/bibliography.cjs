const { escapeText } = require('./site-utils.cjs');

// Only move sources whose full text was checked. A request blocked by a
// publisher's bot protection alone doesn't establish a paywall.
const limitedAccess = new Set([
  'https://researchonline.jcu.edu.au/11613/',
  'https://doi.org/10.1021/acsnano.5c13095',
  'https://doi.org/10.1038/s44221-024-00226-5',
  'https://doi.org/10.1038/s44359-025-00100-x'
]);

const freeCopies = new Map([
  ['https://doi.org/10.3390/mi16030281', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11946175/'],
  ['https://doi.org/10.1038/s44221-024-00226-5', 'https://www.young-jun.kim/uploads/nwater_disinfection_2024.pdf']
]);

function accessOrder({ url }) {
  if (!limitedAccess.has(url)) return 0;
  return freeCopies.has(url) ? 1 : 2;
}

function link(url, label, num) {
  const external = !!url;
  const attributes = external ? ' target="_blank" rel="noopener noreferrer"' : '';
  const aria = num == null ? '' : ' aria-label="Source '+num+'"';
  return '<a href="'+escapeText(url || '#source-'+num)+'"'+attributes+aria+'>'+escapeText(label)+'</a>';
}

function renderBibliography(article) {
  const original = article.id === 'sand-cartels-southeast-asia';
  const ordered = article.citations.slice();
  if (!original) ordered.sort((a, b) => accessOrder(a) - accessOrder(b));

  // The stored number identifies a source. Only the displayed number changes.
  const byNumber = new Map();
  const entries = ordered.map((citation, index) => {
    const { num, url, text } = citation;
    if (url && !/^https:\/\//.test(url)) throw new Error('Invalid source URL '+num+' in '+article.id);
    if (byNumber.has(num)) throw new Error('Duplicate source '+num+' in '+article.id);
    const display = original ? num : index + 1;
    byNumber.set(num, { display, url });
    let body = escapeText(text);
    if (original && url) body = link(url, text);
    else if (url) {
      const urls = [freeCopies.get(url), url].filter(Boolean);
      body += '\n' + urls.map(href => link(href, href)).join('\n');
    }
    return '<li id="source-'+display+'" value="'+display+'">'+body+'</li>';
  }).join('');

  function sourceRefs(block) {
    if (!block.sources?.length) return '';
    const refs = block.sources.map(num => {
      const ref = byNumber.get(num);
      if (!ref) throw new Error('Missing source '+num+' in '+article.id);
      return ref;
    });
    if (!original) refs.sort((a, b) => accessOrder(a) - accessOrder(b));
    return ' <span class="md-source-refs">'+refs.map(({display, url}) =>
      link(url, '['+display+']', display)).join(' ')+'</span>';
  }

  const heading = original ? 'Sources' : 'Bibliography';
  const note = article.sourceNote ? '<p>'+escapeText(article.sourceNote)+'</p>' : '';
  const bibliography = '<section class="mj-sources" id="article-sources"'+(original ? '' : ' data-bibliography')+'>'+
    '<h2>'+heading+'</h2>'+note+'<ol>'+entries+'</ol></section>';
  return { sourceRefs, bibliography };
}

module.exports = { renderBibliography };
