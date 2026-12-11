const songs = [
  {
    "id": "w:track-01",
    "title": "Wild Wels West",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/wild-wels-west.mp3"
  },
  {
    "id": "w:track-02",
    "title": "A Deep Hole in My Soul",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/a-deep-hole-in-my-soul.mp3"
  },
  {
    "id": "w:track-03",
    "title": "A Broken Dream Under the Christmas Tree",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/broken-dream-christmas-tree.mp3"
  },
  {
    "id": "w:track-04",
    "title": "Midnight Collapse",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/midnight-collapse.mp3"
  },
  {
    "id": "w:track-05",
    "title": "Echoes of the Dawn",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/echoes-of-the-dawn.mp3"
  },
  {
    "id": "w:track-06",
    "title": "A December Day in Wels, That Cries",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/a-december-day-in-wels.mp3"
  },
  {
    "id": "w:track-07",
    "title": "Forgotten Tales – Wels",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/forgotten-tales-wels.mp3"
  },
  {
    "id": "w:track-08",
    "title": "My Heart Beating, Bitter Ice",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/my-heart-beating-bitter-ice.mp3"
  },
  {
    "id": "w:track-09",
    "title": "The Quill of Voice",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/the-quill-of-voice.mp3"
  },
  {
    "id": "w:track-10",
    "title": "Torn Pages, Black Words",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/torn-pages-black-words.mp3"
  },
  {
    "id": "w:track-11",
    "title": "The Dragon’s Oath",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/the-dragons-oath.mp3"
  },
  {
    "id": "w:track-12",
    "title": "Tears Unwept, Wounds Unhealed",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/tears-unwept-wounds-unhealed.mp3"
  },
  {
    "id": "w:track-13",
    "title": "Wounded Soul",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/wounded-soul.mp3"
  },
  {
    "id": "w:track-14",
    "title": "Only the Shadow Remains",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/only-the-shadow-remains.mp3"
  },
  {
    "id": "w:track-15",
    "title": "The Unseen Face of Longing",
    "album": "Wild Wels West",
    "src": "../wild-wels-west/assets/music/the-unseen-face-of-longing.mp3"
  },
  {
    "id": "q:typeerror-soul",
    "title": "TypeError: Soul",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/typeerror-soul.m4a"
  },
  {
    "id": "q:who-dreams-the-dreamer",
    "title": "Who Dreams the Dreamer?",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/who-dreams-the-dreamer.m4a"
  },
  {
    "id": "q:who-asked-the-first",
    "title": "Who Asked the First Question?",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/who-asked-the-first.m4a"
  },
  {
    "id": "q:formula-of-love",
    "title": "The Formula of Love",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/formula-of-love.m4a"
  },
  {
    "id": "q:sound-before-silence",
    "title": "The Sound Before Silence",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/sound-before-silence.m4a"
  },
  {
    "id": "q:if-love-has-no-answer",
    "title": "If Love Has No Answer... What Is Passion?",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/if-love-has-no-answer.m4a"
  },
  {
    "id": "q:where-does-time-go",
    "title": "Where Does Time Go?",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/where-does-time-go.m4a"
  },
  {
    "id": "q:what-if-nothing",
    "title": "What If Nothing Never Existed?",
    "album": "Questions to the Universe",
    "src": "../projects/questions-to-the-universe/audio/what-if-nothing.m4a"
  }
];
const catalog = new Map(songs.map(song => [song.id, song]));
const key = 'noxis-univers:playlists-v1';
const $ = id => document.getElementById(id);
const audio = $('player');
window.NoxisEQ?.register(audio);
const sleep = window.NoxisSleep;
const fresh = () => ({ active: 'default', lists: [{ id: 'default', name: 'My playlist', songs: [] }] });
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(key));
    if (!Array.isArray(s?.lists) || !s.lists.length) return fresh();
    const seen = new Set();
    const lists = [];
    for (const l of s.lists.slice(0, 40)) {
      if (!l || typeof l.id !== 'string' || seen.has(l.id) || typeof l.name !== 'string' || !l.name.trim() || !Array.isArray(l.songs)) continue;
      seen.add(l.id);
      lists.push({ id: l.id, name: l.name.trim().slice(0, 60), songs: [...new Set(l.songs.filter(id => catalog.has(id)))] });
    }
    return lists.length ? { active: seen.has(s.active) ? s.active : lists[0].id, lists } : fresh();
  } catch { return fresh(); }
}
let state = restore();
let current = null, sleepStopped = false, playRequest = 0;
const selected = () => state.lists.find(l => l.id === state.active);
const notify = text => { $('status').textContent = text; };
function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { notify('Browser storage is unavailable. Changes last only in this tab.'); }
}
function make(tag, text) {
  const x = document.createElement(tag);
  if (text !== undefined) x.textContent = text;
  return x;
}
function button(text, label, fn, disabled = false) {
  const b = make('button', text);
  b.type = 'button'; b.disabled = disabled;
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', fn);
  return b;
}
function title(song) {
  const holder = make('span');
  holder.append(make('strong', song.title), make('small', song.album));
  return holder;
}
function empty(text) {
  const item = make('li', text);
  item.className = 'empty';
  return item;
}
function renderLists() {
  $('lists').replaceChildren(...state.lists.map(l => new Option(l.name, l.id)));
  $('lists').value = state.active;
  $('removeList').disabled = state.lists.length < 2;
}
function renderLibrary() {
  const album = $('album').value;
  const query = $('search').value.trim().toLocaleLowerCase();
  const found = songs.filter(song => (!album || song.album === album) &&
    (!query || song.title.toLocaleLowerCase().includes(query)));
  const included = new Set(selected().songs);
  $('total').textContent = '(' + found.length + ')';
  $('library').replaceChildren(...(found.length ? found.map(song => {
    const item = make('li');
    const done = included.has(song.id);
    const add = button(done ? 'Added' : '+ Add', 'Add ' + song.title, () => {
      selected().songs.push(song.id);
      add.disabled = true; add.textContent = 'Added';
      notify('Added ' + song.title + '.');
      save(); renderQueue();
      const next = Array.from($('library').querySelectorAll('button:not(:disabled)')).find(b => item.compareDocumentPosition(b) & 4);
      (next || $('search')).focus();
    }, done);
    item.append(title(song), add);
    return item;
  }) : [empty('No songs match.')]));
}
function renderPlayer() {
  const ids = selected().songs;
  const n = ids.indexOf(current);
  $('prev').disabled = n <= 0;
  $('next').disabled = n < 0 || n + 1 >= ids.length;
  $('playList').disabled = !ids.length;
  $('now').textContent = current ? catalog.get(current).title : 'Choose a song to start';
  $('nowAlbum').textContent = current ? catalog.get(current).album : '';
}
function focusQueue(id, action) {
  const b = [...$('queue').querySelectorAll('button')].find(x => x.dataset.song === id && x.dataset.action === action && !x.disabled);
  (b || $('playList')).focus();
}
function renderQueue() {
  const ids = selected().songs;
  $('queue').replaceChildren(...(ids.length ? ids.map((id, i) => {
    const song = catalog.get(id);
    const item = make('li'); const actions = make('div'); actions.className = 'actions';
    if (id === current) { item.classList.add('active'); item.setAttribute('aria-current', 'true'); }
    const play = button('▶', 'Play ' + song.title, () => { playSong(id); focusQueue(id, 'play'); });
    const up = button('↑', 'Move up: ' + song.title, () => shift(i, -1), i === 0);
    const down = button('↓', 'Move down: ' + song.title, () => shift(i, 1), i + 1 === ids.length);
    const remove = button('×', 'Remove ' + song.title, () => {
      if (current === id) resetPlayer();
      ids.splice(i, 1);
      notify('Removed ' + song.title + '.'); save(); renderQueue(); renderLibrary();
      if (ids.length) focusQueue(ids[Math.min(i, ids.length - 1)], 'remove');
      else $('search').focus();
    });
    [play, up, down, remove].forEach((b, n) => {b.dataset.song = id; b.dataset.action = ['play','up','down','remove'][n];});
    actions.append(play, up, down, remove);
    item.append(title(song), actions);
    return item;
  }) : [empty('Add songs from the music library.')]));
  renderPlayer();
}
function shift(index, delta) {
  const ids = selected().songs;
  const n = index + delta;
  if (n < 0 || n >= ids.length) return;
  const id = ids[index];
  [ids[n], ids[index]] = [ids[index], ids[n]];
  notify('Moved ' + catalog.get(id).title + ' to ' + (n + 1) + '.');
  save(); renderQueue(); focusQueue(id, delta > 0 ? 'down' : 'up');
}
function resetPlayer() {
  playRequest++; audio.pause(); current = null;
  audio.removeAttribute('src'); audio.load();
}
async function playSong(id, automatic = false) {
  sleep?.check();
  if (automatic && sleepStopped) return;
  if (!catalog.has(id) || !selected().songs.includes(id)) return;
  const request = ++playRequest;
  if (!automatic) sleepStopped = false;
  audio.pause();
  current = id;
  audio.src = catalog.get(id).src;
  renderQueue();
  window.NoxisEQ?.prepare(audio, true);
  try { await audio.play(); }
  catch {
    if (request === playRequest && !sleepStopped) notify('Playback could not start. Press Play again or choose another song.');
  }
}
function go(by, automatic = false) {
  const ids = selected().songs;
  const i = ids.indexOf(current) + by;
  if (i >= 0 && i < ids.length) playSong(ids[i], automatic);
  else if (automatic && !sleepStopped) notify('End of playlist.');
}
function renderTimer() {
  if (!sleep) return;
  const r = sleep.now().remaining;
  const sec = Math.ceil(r / 1000);
  const t = r ? '☾ ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') : '';
  if ($('timer').textContent !== t) $('timer').textContent = t;
}
$('album').append(...[...new Set(songs.map(s => s.album))].map(a => new Option(a, a)));
$('album').addEventListener('change', renderLibrary);
$('search').addEventListener('input', renderLibrary);
$('lists').addEventListener('change', () => { resetPlayer(); state.active = $('lists').value; save(); renderLibrary(); renderQueue(); });
$('create').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('name').value.trim();
  if (!name) return;
  if (state.lists.length >= 40) { notify('You can save up to 40 playlists in this browser.'); return; }
  if (state.lists.some(l => l.name.toLocaleLowerCase() === name.toLocaleLowerCase())) { notify('A playlist with that name already exists.'); return; }
  resetPlayer();
  const id = 'list-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  state.lists.push({ id, name, songs: [] }); state.active = id;
  $('name').value = ''; notify('Playlist created.');
  save(); renderLists(); renderLibrary(); renderQueue(); $('search').focus();
});
$('removeList').addEventListener('click', () => {
  if (state.lists.length < 2 || !window.confirm('Delete this playlist from this browser? The songs stay in the library.')) return;
  resetPlayer();
  state.lists = state.lists.filter(l => l.id !== state.active); state.active = state.lists[0].id;
  notify('Playlist deleted.'); save(); renderLists(); renderLibrary(); renderQueue(); $('lists').focus();
});
$('playList').addEventListener('click', () => playSong(selected().songs[0]));
$('prev').addEventListener('click', () => go(-1));
$('next').addEventListener('click', () => go(1));
audio.addEventListener('timeupdate', () => sleep?.check());
audio.addEventListener('play', () => { if (!audio.paused) sleepStopped = false; });
audio.addEventListener('ended', () => { sleep?.check(); if (!sleepStopped) go(1, true); });
audio.addEventListener('error', () => { if (current && !sleepStopped) notify('This song could not load. Try another one.'); });
sleep?.onExpire(() => {
  if (!current) return;
  sleepStopped = true; playRequest++;
  audio.pause();
  notify('Sleep timer ended. Playback paused.');
});
const tick = setInterval(renderTimer, 1000);
window.addEventListener('pagehide', event => { if (!event.persisted) clearInterval(tick); });
renderLists(); renderLibrary(); renderQueue(); renderTimer();
