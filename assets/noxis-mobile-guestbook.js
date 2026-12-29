(() => {
'use strict';
const link = (title, detail, icon, href, image) => ({title, detail, icon, href, image});
const action = (title, detail, icon, target, openUniverse = false, image) => ({title, detail, icon, target, openUniverse, image});
const albums = [
  link('The Whisper of My Soul', 'Tara Noxis · Two volumes · 18 tracks', '♫', 'https://whisper-of-my-soul-vortex.taranoxis-author.chatgpt.site/', 'https://whisper-of-my-soul-vortex.taranoxis-author.chatgpt.site/aproape/01-butterfly-original.png'),
  link('The Heart Remembers', 'Tara Noxis · 8 tracks', '♫', 'https://the-heart-remembers-noxis-stage.taranoxis-author.chatgpt.site/', 'https://the-heart-remembers-noxis-stage.taranoxis-author.chatgpt.site/assets/album.webp'),
  link('Nebunia inimii', 'Tara Noxis · 8 tracks + bonus · 52 min', '♫', 'nebunia-inimii/', 'nebunia-inimii/portal.webp'),
  link('Mein Leben ist ein Kabarett', 'Tara Noxis · 8 tracks · 34 min', '♫', 'kabarett/', 'kabarett/portal.webp'),
  link('Jenseits der Worte', 'Tara Noxis · Listen to the album', '♫', 'jenseits-der-worte/', 'https://jenseits-der-worte.taranoxis-author.chatgpt.site/cover.png'),
  link('The Voice Behind the Shadows', 'Tara Noxis · Listen to the EP', '♫', 'tara-noxis/', 'tara-noxis/assets/shadows/album-cover.webp'),
  action('Questions to the Universe', 'Explore the album', '✧', 'questionsGalaxyButton', false, 'projects/questions-to-the-universe/assets/entrance-cover.webp'),
  link('WILD WELS WEST', 'Listen to the EP', '♫', 'wild-wels-west/', 'wild-wels-west/assets/backgrounds/cover-official.jpg'),
  link('After Midnight · Blues Bar', 'Enter the Blues Bar', '♫', 'blues-bar/', 'blues-bar/assets/images/bar.webp'),
  link('HAOS NOXIS · The Laptop Blues', 'NOXIS Garage · 6 tracks & manga preview', '♫', 'blues-bar/garage/', 'blues-bar/garage/assets/cover.webp'),
  link('Vocea Libertății', 'Enter the Sanctuar', '♫', 'sanctuar/', 'sanctuar/assets/entry.webp'),
  link('GENESIS', 'Listen to the EP', '✷', 'genesis/', 'genesis/media/01.webp'),
];
const areas = [
  action('Choose your path', 'Explore the Universe', '✦', 'biggerButton', false, 'assets/choose-your-path-final.png'),
  link('NOXIS Atelier', 'Explore the looks', '✦', 'atelier/', 'atelier/entrance.webp'),
  action('NOXIS Entities', 'Meet the NOXIS family', '✧', 'galleryButton', false, 'assets/noxis-entities-entrance.webp'),
  link('NOXIS TV', 'Play music with a video or cover', '▸', 'noxis-tv/', 'assets/mobile-card-covers/tv.svg'),
  link('Music & Video Studio', 'Open the studio', '♫', 'music-video/', 'assets/mobile-card-covers/studio.svg'),
  link('Playlists', 'Open your music library', '♫', 'playlists/', 'assets/mobile-card-covers/playlists.svg'),
  action('Sleep Timer', 'Set a time to stop playback', '◷', 'noxisSleepCard', false, 'assets/noxis-sleep-cover.webp'),
  action('Equalizer', 'Shape your listening sound', '≋', 'noxisEqCard', false, 'assets/mobile-card-covers/equalizer.svg'),
  link('AI Friends', 'Meet the AI companions', '✦', 'ai-friends/', 'assets/mobile-card-covers/friends.svg'),
  link('Books / Archive', 'Browse the books', '▤', 'books/', 'assets/mobile-card-covers/books.svg'),
  link('NOXIS Academy', 'Explore the lessons', '✎', 'academy/', 'academy/assets/entrance.webp'),
  link('NOXIS Legal Academy · AR_ON', 'Legal education · Presentation', '⚖', 'academy/legal/', 'academy/legal/assets/entrance.webp'),
  link('NYXAR SENTINEL', 'Windows security monitor · Private beta presentation', '◉', 'https://nyxar-sentinel.taranoxis-author.chatgpt.site/', 'https://nyxar-sentinel.taranoxis-author.chatgpt.site/nyxar-icon.png'),
  link('Create', 'Open the creative space', '✎', 'create/', 'create/universe.webp'),
  link('AI Tools', 'Open the AI Release Assistant', '✧', 'ai-tools/', 'assets/mobile-card-covers/tools.svg'),
  action('Discover', 'Find NOXIS projects', '✷', 'discoverHotspot', false, 'assets/mobile-card-covers/discover.svg'),
  action('Guestbook', 'Read or leave a message', '✉', 'learnButton', false, 'assets/mobile-card-covers/guestbook.svg'),
  link('NOXIS Android Apps', 'Explore the Android collection', '↓', 'android-apps/', 'assets/mobile-card-covers/app.svg'),
];
const paths = [
  areas.find(item => item.href === 'books/'),
  areas.find(item => item.href === 'ai-friends/'),
  areas.find(item => item.href === 'create/'),
  action('Discover', 'Find NOXIS projects', '✷', 'discoverHotspot', false, 'assets/mobile-card-covers/discover.svg'),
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
