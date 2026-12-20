(() => {
'use strict';
const link = (title, detail, icon, href, image) => ({title, detail, icon, href, image});
const action = (title, detail, icon, target, openUniverse = false, image) => ({title, detail, icon, target, openUniverse, image});
const albums = [
  link('The Voice Behind the Shadows', 'Tara Noxis · Listen to the EP', '♫', 'tara-noxis/', 'tara-noxis/assets/shadows/album-cover.webp'),
  action('Questions to the Universe', 'Explore the album', '✧', 'questionsGalaxyButton', false, 'projects/questions-to-the-universe/assets/entrance-cover.webp'),
  link('WILD WELS WEST', 'Listen to the EP', '♫', 'wild-wels-west/', 'wild-wels-west/assets/backgrounds/cover-official.jpg'),
  link('After Midnight · Blues Bar', 'Enter the Blues Bar', '♫', 'blues-bar/', 'blues-bar/assets/images/bar.webp'),
  link('Vocea Libertății', 'Enter the Sanctuar', '♫', 'sanctuar/', 'sanctuar/assets/entry.webp'),
];
const areas = [
  action('Choose your path', 'Explore the Universe', '✦', 'biggerButton'),
  link('GENESIS', 'Listen to the EP', '✷', 'genesis/', 'genesis/media/01.webp'),
  link('NOXIS Atelier', 'Explore the looks', '✦', 'atelier/'),
  action('NOXIS Entities', 'Meet the NOXIS family', '✧', 'galleryButton', false, 'assets/noxis-entities-entrance.webp'),
  link('NOXIS TV', 'Play music with a video or cover', '▸', 'noxis-tv/'),
  link('Music & Video Studio', 'Open the studio', '♫', 'music-video/'),
  link('Playlists', 'Open your music library', '♫', 'playlists/'),
  action('Sleep Timer', 'Set a time to stop playback', '◷', 'noxisSleepCard'),
  action('Equalizer', 'Shape your listening sound', '≋', 'noxisEqCard'),
  link('AI Friends', 'Meet the AI companions', '✦', 'ai-friends/'),
  link('Books / Archive', 'Browse the books', '▤', 'books/'),
  link('NOXIS Academy', 'Explore the lessons', '✎', 'academy/'),
  link('Create', 'Open the creative space', '✎', 'create/'),
  link('AI Tools', 'Open the AI Release Assistant', '✧', 'ai-tools/'),
  action('Discover', 'Find NOXIS projects', '✷', 'discoverHotspot', true),
  action('Guestbook', 'Read or leave a message', '✉', 'learnButton'),
  link('Get the App', 'Open Gumroad in a new tab', '↓', 'https://taranoxis.gumroad.com/l/mswit?wanted=true'),
];
const paths = [
  areas.find(item => item.href === 'books/'),
  areas.find(item => item.href === 'ai-friends/'),
  areas.find(item => item.href === 'create/'),
  action('Discover', 'Find NOXIS projects', '✷', 'discoverHotspot'),
  action('Back', 'Return to the homepage', '‹', 'universeClose'),
];
function card(item) {
  const el = document.createElement(item.href ? 'a' : 'button');
  el.className = 'noxis-touch-card';
  if (item.href) {
    el.href = item.href;
    if (item.href.startsWith('https:')) { el.target = '_blank'; el.rel = 'noopener'; }
  } else {
    el.type = 'button';
    const target = document.getElementById(item.target);
    if (target?.getAttribute('aria-haspopup')) el.setAttribute('aria-haspopup', target.getAttribute('aria-haspopup'));
    if (target?.getAttribute('aria-controls')) el.setAttribute('aria-controls', target.getAttribute('aria-controls'));
    el.addEventListener('click', () => {
      if (item.openUniverse) document.getElementById('universe')?.classList.add('open');
      document.getElementById(item.target)?.click();
    });
  }
  const thumb = document.createElement('span');
  thumb.className = 'noxis-touch-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  thumb.textContent = item.icon;
  if (item.image) {
    const img = document.createElement('img');
    img.alt = '';
    img.width = img.height = 52;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => img.remove(), {once: true});
    img.src = item.image;
    thumb.append(img);
  }
  const copy = document.createElement('span');
  copy.className = 'noxis-touch-copy';
  const name = document.createElement('strong');
  name.textContent = item.title;
  const detail = document.createElement('small');
  detail.textContent = item.detail;
  copy.append(name, detail);
  el.append(thumb, copy);
  return el;
}
function makeNav(title, items, className = '') {
  const nav = document.createElement('nav');
  nav.className = 'noxis-mobile-nav ' + className;
  nav.setAttribute('aria-label', title);
  const heading = document.createElement('h2');
  heading.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'noxis-mobile-grid';
  grid.append(...items.map(card));
  nav.append(heading, grid);
  return nav;
}
function init() {
  const world = document.querySelector('.world');
  const shell = document.querySelector('.universe-shell');
  if (!world || !shell || world.querySelector('.noxis-mobile-nav')) return;
  world.append(makeNav('ALBUMS', albums, 'noxis-mobile-albums'), makeNav('NOXIS UNIVERS', areas));
  shell.prepend(makeNav('CHOOSE YOUR PATH', paths));
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once: true});
else init();
})();
