const { escapeText: esc, articlePath } = require('./site-utils.cjs');
const { articleAuthors } = require('./article-authors.cjs');
const { sortArticles } = require('./article-dates.cjs');
const { contributorFor } = require('./post-info.cjs');

const contributeUrl = 'mailto:xingtong.themargins@gmail.com?subject=' + encodeURIComponent('A field note for The Margins') + '&body=' + encodeURIComponent('Name to credit:\nPlace:\nMonth / year:\n\nWhat I noticed:\n\nPhoto credit / permission:\n\nPlease attach your photos before sending.');
const joinUrl = 'mailto:xingtong.themargins@gmail.com?subject=' + encodeURIComponent('Joining The Margins') + '&body=' + encodeURIComponent('Name:\n\nA little about me:\n\nWhat I would like to share:\n');
const noteDate = date => new Date((date.length === 7 ? date + '-01' : date) + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', ...(date.length > 7 ? { day: 'numeric' } : {}), year: 'numeric', timeZone: 'UTC' });

function noteMedia(note) {
  return note.media || [...(note.photos || []).map(photo => ({ ...photo, type: 'image' })), ...(note.videos || []).filter(video => video.src).map(video => ({ ...video, type: 'video' }))];
}

function noteAuthors(note, members) {
  return [note.author, ...(note.coauthors || [])].map(id => {
    const author = members.find(member => member.id === id);
    if (!author) throw new Error('Unknown field note author: ' + id);
    return author;
  });
}

function videoPlayer(video) {
  return `<video controls playsinline preload="metadata"${video.width && video.height ? ` width="${esc(video.width)}" height="${esc(video.height)}"` : ''}${video.poster ? ` poster="${esc(video.poster)}"` : ''} aria-label="${esc(video.title)}"><source src="${esc(video.src)}" type="video/mp4"><a href="${esc(video.src)}">Watch ${esc(video.title)}</a></video>`;
}

function mediaRatio(item) {
  const ratio = Number(item.width) / Number(item.height);
  return Number.isFinite(ratio) && ratio > 0 ? ratio.toFixed(5) : item.type === 'video' ? '1.77778' : '1.33333';
}

function renderNotes(notes, members) {
  return notes.map(note => {
    const authors = noteAuthors(note, members);
    return `<article class="md-note-entry" id="${esc(note.id)}" data-note-id="${esc(note.id)}" data-note-date="${esc(note.date)}" aria-labelledby="${esc(note.id)}-title">
      <header><p class="md-note-meta">${noteTime(note)} · ${authors.map(author => `<a href="/about/#member-${esc(author.id)}">${esc(author.name)}</a>`).join(' and ')}</p>
      <h2 id="${esc(note.id)}-title"><a href="#${esc(note.id)}">${esc(note.title)}</a></h2></header>
      ${note.text ? `<p class="md-note-text">${esc(note.text)}</p>` : ''}
      <div class="md-note-photos" role="region" aria-label="Photos and videos from this field note">${noteMedia(note).map((item, index) => `<figure style="--note-ratio:${mediaRatio(item)}">${item.type === 'video' ? videoPlayer(item) : `<a href="${esc(item.src)}" aria-label="View full image: ${esc(item.alt)}"><img${item.fit === 'contain' ? ' class="md-note-image-contain"' : ''} src="${esc(item.src)}" alt="${esc(item.alt)}" width="${item.width}" height="${item.height}" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}></a>`}${item.caption ? `<figcaption>${esc(item.caption)}</figcaption>` : ''}</figure>`).join('')}</div>
      ${note.credit === '' ? '' : `<p class="md-note-credit">${note.credit ? esc(note.credit) : `${noteMedia(note).some(item => item.type === 'video') ? 'Photos and videos' : 'Photographs'} by ${authors.map(author => esc(author.name)).join(' and ')}`}</p>`}
    </article>`;
  }).join('\n');
}

function previewPhoto(note) {
  const media = noteMedia(note);
  if (!note.previewImage) return media[0];
  const photo = media.find(item => item.type === 'image' && item.src === note.previewImage);
  if (!photo) throw new Error('Unknown preview image for ' + note.id);
  return photo;
}

function photoTag(item) {
  return `<img src="${esc(item.src)}" alt="${esc(item.alt)}" width="${item.width}" height="${item.height}" loading="lazy" decoding="async">`;
}

function noteByline(note, members) {
  return noteAuthors(note, members).map(author => esc(author.name)).join(' and ');
}

function noteTime(note) {
  return `${note.dateLabel ? esc(note.dateLabel) + ' ' : ''}<time datetime="${esc(note.date)}">${esc(noteDate(note.date))}</time>`;
}

function renderMembers(members, notes, articles) {
  // Match only curated credits. A reader's display name is never a byline.
  const samples = new Map();
  for (const note of notes) {
    for (const author of noteAuthors(note, members)) {
      if (!samples.has(author.id)) samples.set(author.id, {href:'/field-notes/#' + note.id, title:note.title});
    }
  }
  for (const article of sortArticles(articles)) {
    for (const author of articleAuthors(article)) {
      const member = contributorFor(author.name);
      if (member && !samples.has(member.id)) samples.set(member.id, {href:articlePath(article), title:article.displayTitle || article.title});
    }
  }
  return members.map(member => {
    const work = samples.get(member.id);
    return `<article class="md-member" id="member-${esc(member.id)}">
    ${member.avatar ? `<img class="md-member-avatar" src="${esc(member.avatar)}" alt="${esc(member.name)}" width="64" height="64" loading="lazy">` : `<span class="md-member-avatar md-member-initial" style="background-color:${esc(member.avatarColor || '#35584f')}" aria-hidden="true">${esc(member.initial || member.name[0].toUpperCase())}</span>`}
    <div class="md-member-info"><h3>${esc(member.name)}</h3><p class="md-member-username">@${esc(member.username || member.id)}</p>
    <p class="md-member-role">${esc(member.role)}</p>
    ${work ? `<a class="md-member-work" href="${esc(work.href)}">${esc(work.title)}</a>` : ''}</div>
  </article>`;
  }).join('\n');
}

function renderNotePreview(notes, members) {
  return notes.slice(0, 3).map(note => {
    const item = previewPhoto(note);
    const href = `/field-notes/#${esc(note.id)}`;
    return `<article class="md-note-preview">
      ${item.type === 'video' ? videoPlayer(item) : `<a tabindex="-1" aria-hidden="true" href="${href}">${photoTag(item)}</a>`}
      <div><p class="md-note-meta">${noteTime(note)}</p>
        <h3><a href="${href}">${esc(note.title)}</a></h3>
        <p class="md-note-byline">${noteByline(note, members)}</p></div>
    </article>`;
  }).join('\n');
}

function noteById(notes, id) {
  const note = notes.find(n => n.id === id);
  if (!note) throw new Error('Missing linked field note: ' + id);
  return note;
}

function renderTuasPhotos(notes, members) {
  const note = noteById(notes, '2026-07-25-tuas');
  const pair = noteMedia(note).slice(0,2);
  return `<figure class="md-tuas">
    <a href="/field-notes/#${esc(note.id)}">
      ${pair.map(photo => `<span style="flex:${mediaRatio(photo)}">${photoTag(photo)}</span>`).join('')}
    </a>
    <figcaption>${esc(pair[0].caption)} <a href="/field-notes/#${esc(note.id)}">${esc(note.title)}</a>, ${esc(noteDate(note.date))}. ${noteByline(note,members)}.</figcaption>
  </figure>`;
}

// These are links to separate, credited observations, outside the signed article.
const features = [
  {stories:['after-wang-fuk-court'], title:'Wang Fuk Court, Hong Kong', notes:['2026-08-16-wang-fuk-court','2026-02-08-wang-fuk-court','2025-12-02-wang-fuk-court']},
  {stories:['after-the-fire-before-a-lease','cws-after-the-la-fires'], title:'The Los Angeles fires', notes:['la-wildfire-steven-h','la-wildfires-zoherpro']},
  {stories:['after-cws-orange-county'], notes:['2026-08-cws-farewell']},
  {stories:['sunday-rooms-central','hong-kong-live-in-private-space'], notes:['2024-11-16-mong-kok']}
];
function relatedNotes(article, notes, members) {
  const group = features.find(f => f.stories.includes(article.id));
  if (!group) return '';
  const items = group.notes.map(id => noteById(notes, id));
  const title = group.title || items[0].title;
  return `<aside class="md-related-notes" aria-labelledby="related-notes-title">
    <div class="md-section-rule"><h2 id="related-notes-title">${esc(title)}</h2><a href="/field-notes/">Notes on Displacement →</a></div>
    <div class="md-contributors">${items.map(note => {
      const photo = previewPhoto(note);
      return `<a href="/field-notes/#${esc(note.id)}" style="--note-ratio:${mediaRatio(photo)}">
        <span><strong>${noteByline(note, members)}</strong> ${noteTime(note)}</span>
        ${photoTag(photo)}
      </a>`;
    }).join('')}</div>
  </aside>`;
}

module.exports = { contributeUrl, joinUrl, renderNotes, renderMembers, renderNotePreview, renderTuasPhotos, relatedNotes };
