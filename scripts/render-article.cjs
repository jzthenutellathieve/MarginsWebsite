const { escapeText } = require('./site-utils.cjs');
const { shortTitle, datelineHtml } = require('./editorial.cjs');
const { renderBibliography } = require('./bibliography.cjs');
const {postInfo} = require('./post-info.cjs');
function renderArticle(article, snippets, assets) {
  const id = article.id;
  const isDevice = id === 'tehg-uv-water-access';
  const dateline = datelineHtml(article);
  const diagram = isDevice ? snippets['device-figure'] : '';
  const embeddedVideo = isDevice ? snippets['device-video'] : '';
  const projectLinks = isDevice ? '<div class="md-project-links"><a class="md-nav-link" href="/projects/water/">Read the full water project →</a><a href="/projects/water/#laboratory-video">Watch the laboratory video ↓</a></div>' : '';
  const { sourceRefs, bibliography } = renderBibliography(article);
    const projectNote = article.projectNote ? '<p class="md-update-date">'+escapeText(article.projectNote)+'</p>' : '';
    const reportingNote = article.reportingNote ? '<p class="mj-reader-context">'+escapeText(article.reportingNote)+'</p>' : '';
    const blocks = article.content.map((block, index) => {
      if (block.type === 'paragraph') return '<p>'+escapeText(block.text)+sourceRefs(block)+'</p>';
      if (block.type === 'heading') return (isDevice && block.text === 'One lamp, two electrical demands' ? embeddedVideo : '')+'<h2 id="section-'+index+'">'+escapeText(block.text)+'</h2>';
      if (block.type === 'pullquote') return '<blockquote><p>“'+escapeText(block.text)+'”</p><cite>'+escapeText(block.attribution)+'</cite></blockquote>';
      if (block.type === 'stat') return '<p class="mj-number-note"><strong>'+escapeText(block.number)+'</strong> · '+escapeText(block.label)+sourceRefs(block)+'</p>';
      if (block.type === 'image') {
        if (!assets[block.src]) throw new Error('Unmigrated article photo: '+block.src);
        const creditLink = (label, url) => {
          if (url && !/^https:\/\//.test(url)) throw new Error('Invalid photo credit URL in '+id);
          return url ? '<a href="'+escapeText(url)+'" target="_blank" rel="noopener noreferrer">'+escapeText(label)+'</a>' : escapeText(label);
        };
        const photoCredit = (block.photographer ? 'Photo: '+creditLink(block.photographer, block.photographerUrl)+' / ' : '')
          +creditLink(block.source, block.sourceUrl)
          +(block.license ? ' · '+creditLink(block.license, block.licenseUrl) : '')
          +(block.changes ? '. '+escapeText(block.changes) : '');
        return '<figure><img class="mj-image" loading="'+(block.eager ? 'eager' : 'lazy')+'"'+(block.eager ? ' fetchpriority="high"' : '')+' decoding="async" data-mj-asset="'+escapeText(block.src)+'" alt="'+escapeText(block.alt)+'"><figcaption>'+escapeText(block.caption)+'<br>'+photoCredit+'</figcaption></figure>';
      }
      throw new Error('Unmigrated article block: '+block.type);
    }).join('');
    const meta = postInfo(article, dateline, shortTitle(article));
    const recognition = article.award ? '<p class="md-update-date">'+escapeText(article.award)+'</p>' : '';
    return '<header class="mj-reader-head">'+meta+'<h1>'+escapeText(shortTitle(article))+'</h1>'+(article.deck ? '<p class="mj-reader-subhead">'+escapeText(article.deck)+'</p>' : '')+'<p class="mj-reader-deck">'+escapeText(article.subtitle)+'</p>'+reportingNote+recognition+projectNote+projectLinks+'</header><div class="mj-reader-body">'+diagram+blocks+bibliography+'</div>';
}
module.exports = { renderArticle };
