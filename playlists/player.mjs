import {readLibrary, readAudio, saveLocalTrack, removeLocalTrack} from './local-library.mjs?v=1';

const songs = [];
const catalog = new Map(songs.map(song => [song.id, song]));
const localAlbum = 'Your files';
const localId = id => typeof id === 'string' && /^local:[a-z0-9-]{8,70}$/.test(id);
const key = 'noxis-univers:local-playlists-v2';
const previousKey = 'noxis-univers:playlists-v1';
const $ = id => document.getElementById(id);
const audio = $('player');
window.NoxisEQ?.register(audio);
const sleep = window.NoxisSleep;
const fresh = () => ({ active: 'default', lists: [{ id: 'default', name: 'My playlist', songs: [] }] });
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(previousKey));
    if (!Array.isArray(s?.lists) || !s.lists.length) return fresh();
    const seen = new Set();
    const lists = [];
    for (const l of s.lists.slice(0, 40)) {
      if (!l || typeof l.id !== 'string' || seen.has(l.id) || typeof l.name !== 'string' || !l.name.trim() || !Array.isArray(l.songs)) continue;
      seen.add(l.id);
      lists.push({ id: l.id, name: l.name.trim().slice(0, 60), songs: [...new Set(l.songs.filter(id => catalog.has(id) || localId(id)))] });
    }
    return lists.length ? { active: seen.has(s.active) ? s.active : lists[0].id, lists } : fresh();
  } catch { return fresh(); }
}
let state = restore();
let current = null, playbackMode = 'playlist', sleepStopped = false, playRequest = 0;
let activeObjectUrl = null;
const activeQueue = () => playbackMode === 'playlist' ? selected().songs.filter(id => catalog.has(id)) : [];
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

const expandedAlbums = new Set();

function renderLibrary() {
  const album = $('album').value;
  const query = $('search').value.trim().toLocaleLowerCase();

  const found = [...catalog.values()].filter(song =>
    (!album || song.album === album) &&
    (!query ||
      song.title.toLocaleLowerCase().includes(query) ||
      song.album.toLocaleLowerCase().includes(query))
  );

  const included = new Set(selected().songs);
  const groups = new Map();

  for (const song of found) {
    if (!groups.has(song.album)) groups.set(song.album, []);
    groups.get(song.album).push(song);
  }

  $('total').textContent = '(' + found.length + ')';
  const library = $('library');
  library.replaceChildren();

  if (!found.length) {
    library.append(empty(catalog.size ? 'No songs match.' : 'Add your own audio files to begin.'));
    return;
  }

  for (const [name, tracks] of groups) {
    const group = make('li');
    group.className = 'album-group';

    const details = make('details');
    details.className = 'album-details';
    details.open = Boolean(query || album || expandedAlbums.has(name));

    details.addEventListener('toggle', () => {
      if (!query && !album) {
        if (details.open) expandedAlbums.add(name);
        else expandedAlbums.delete(name);
      }
    });

    const summary = make('summary');
    const heading = make('span', name);
    heading.className = 'album-name';

    const count = make('small',
      tracks.length + (tracks.length === 1 ? ' track' : ' tracks')
    );

    summary.append(heading, count);
    details.append(summary);

    const tools = make('div');
    tools.className = 'album-tools';

    const allTracks = [...catalog.values()].filter(
      song => song.album === name
    );

    const complete = allTracks.every(
      song => included.has(song.id)
    );

    const addAlbum = button(
      complete ? 'Files added' : '+ Add all files',
      'Add all your files: ' + name,
      () => {
        const ids = selected().songs;
        let added = 0;

        for (const song of allTracks) {
          if (!ids.includes(song.id)) {
            ids.push(song.id);
            added++;
          }
        }

        expandedAlbums.add(name);
        save();
        renderQueue();
        renderLibrary();
        notify(added + ' tracks added from ' + name + '.');
      },
      complete
    );

    tools.append(addAlbum);
    details.append(tools);

    const list = make('ul');
    list.className = 'songs album-tracks';

    for (const song of tracks) {
      const item = make('li');
      const actions = make('div');
      actions.className = 'actions library-actions';

      const play = button(
        '▶',
        'Play ' + song.title,
        () => playSong(song.id, {mode:'single'})
      );

      const done = included.has(song.id);

      const add = button(
        done ? 'Added' : '+',
        'Add ' + song.title,
        () => {
          if (!selected().songs.includes(song.id)) {
            selected().songs.push(song.id);
          }
          expandedAlbums.add(name);
          save();
          renderQueue();
          renderLibrary();
          notify('Added ' + song.title + '.');
        },
        done
      );

      actions.append(play, add);

      if (song.local) {
        const forget = button(
          '×',
          'Remove local file: ' + song.title,
          () => forgetFile(song.id)
        );
        forget.className = 'forget-file';
        actions.append(forget);
      }

      item.append(make('span', song.title), actions);
      list.append(item);
    }

    details.append(list);
    group.append(details);
    library.append(group);
  }
}

function renderPlayer() {
  const ids = activeQueue();
  const n = ids.indexOf(current);
  const song = catalog.get(current);
  $('prev').disabled = n <= 0;
  $('next').disabled = n < 0 || n + 1 >= ids.length;
  $('playList').disabled = !selected().songs.some(id => catalog.has(id));
  $('now').textContent = song ? song.title : 'Choose a song to start';
  $('nowAlbum').textContent = song ? song.album + (playbackMode === 'single' ? ' · Single track' : ' · ' + selected().name) : '';
}

function updateNavigation() {
  const playing = !audio.paused && !audio.ended;
  for (const id of ['homeLink','sleepLink']) {
    const link = $(id);
    if (playing) link.target = '_blank';
    else link.removeAttribute('target');
  }
  $('homeLink').textContent = playing ? 'NOXIS UNIVERS ↗' : '← NOXIS UNIVERS';
  $('sleepLink').textContent = playing ? '☾ Sleep Timer ↗' : '☾ Sleep Timer';
}
function focusQueue(id, action) {
  const b = [...$('queue').querySelectorAll('button')].find(x => x.dataset.song === id && x.dataset.action === action && !x.disabled);
  (b || $('playList')).focus();
}
function renderQueue() {
  const ids = selected().songs;
  $('queue').replaceChildren(...(ids.length ? ids.map((id, i) => {
    const song = catalog.get(id) || {title:'Local file unavailable', album:'Your files'};
    const item = make('li'); const actions = make('div'); actions.className = 'actions';
    if (id === current && playbackMode === 'playlist') { item.classList.add('active'); item.setAttribute('aria-current', 'true'); }
    const play = button('▶', 'Play ' + song.title, () => { playSong(id); focusQueue(id, 'play'); }, !catalog.has(id));
    const up = button('↑', 'Move up: ' + song.title, () => shift(i, -1), i === 0);
    const down = button('↓', 'Move down: ' + song.title, () => shift(i, 1), i + 1 === ids.length);
    const remove = button('×', 'Remove ' + song.title, () => {
      if (current === id && playbackMode === 'playlist') resetPlayer();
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
  notify('Moved ' + (catalog.get(id)?.title || 'local file') + ' to ' + (n + 1) + '.');
  save(); renderQueue(); focusQueue(id, delta > 0 ? 'down' : 'up');
}
function clearSource() {
  audio.pause();
  audio.removeAttribute('src'); audio.load();
  if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
  activeObjectUrl = null;
}
function resetPlayer() {
  playRequest++; current = null; playbackMode = 'playlist';
  clearSource(); updateNavigation();
}
async function playSong(id, {automatic = false, mode = 'playlist'} = {}) {
  sleep?.check();
  if (automatic && sleepStopped) return;
  const song = catalog.get(id);
  if (!song || (mode === 'playlist' && !selected().songs.includes(id))) return;
  const request = ++playRequest;
  if (!automatic) sleepStopped = false;
  clearSource();
  current = id; playbackMode = mode;
  renderQueue();
  window.NoxisEQ?.prepare(audio, !automatic);
  try {
    let source = song.src;
    if (song.local) {
      const blob = await readAudio(id);
      if (request !== playRequest || sleepStopped) return;
      if (!(blob instanceof Blob) || !blob.size) {
        notify('This local file is unavailable. Add the file again or choose another song.');
        return;
      }
      source = activeObjectUrl = URL.createObjectURL(blob);
    }
    if (request !== playRequest || sleepStopped) return;
    audio.src = source;
    window.NoxisEQ?.prepare(audio, !automatic);
    await audio.play();
  } catch (error) {
    if (request !== playRequest || sleepStopped) return;
    notify(error?.name === 'NotAllowedError' ? 'Press Play on the audio bar to start.' :
      'Playback could not start. Try another song or a different audio format.');
  }
}
function go(by, automatic = false) {
  const ids = activeQueue();
  const i = ids.indexOf(current) + by;
  if (i >= 0 && i < ids.length && playbackMode === 'playlist') playSong(ids[i], {automatic});
  else if (automatic && !sleepStopped && playbackMode === 'playlist') notify('End of playlist.');
}

const isAudioFile = file => file.size > 0 &&
  (/^audio\//i.test(file.type) || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|aif|aiff)$/i.test(file.name));
const signature = file => JSON.stringify([file.name, file.size, file.lastModified]);
const syncLocalLibrary = async () => {
  const tracks = await readLibrary();
  for (const song of tracks) {
    if (!localId(song.id) || typeof song.title !== 'string') continue;
    catalog.set(song.id, {...song, local:true, album:localAlbum});
  }
};

async function importFiles(files) {
  if (!files.length) return;
  const choose = $('chooseAudio');
  choose.disabled = true;
  let added = 0, skipped = 0, failed = 0;
  try {
    await libraryReady;
    const signatures = new Set([...catalog.values()].filter(x => x.local).map(x => x.signature));
    for (const file of files) {
      const sig = signature(file);
      if (!isAudioFile(file) || signatures.has(sig)) { skipped++; continue; }
      const track = {
        id:'local:' + (crypto.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)),
        title:file.name.replace(/\.[^.]+$/, '').trim().slice(0,200) || 'Audio file',
        local:true, album:localAlbum, signature:sig
      };
      try {
        await saveLocalTrack(track, file);
        catalog.set(track.id, track); signatures.add(sig); added++;
      } catch { failed++; }
    }
    if (added) { $('album').value = localAlbum; $('search').value = ''; renderLibrary(); renderQueue(); }
    const parts = [];
    if (added) parts.push(added + (added === 1 ? ' file saved in this browser.' : ' files saved in this browser.'));
    if (skipped) parts.push(skipped + ' duplicate or unsupported ' + (skipped === 1 ? 'file skipped.' : 'files skipped.'));
    if (failed) parts.push('Could not save ' + failed + (failed === 1 ? ' file. ' : ' files. ') + 'Browser storage may be full or unavailable.');
    notify(parts.join(' '));
  } finally { choose.disabled = false; choose.focus(); }
}

async function forgetFile(id) {
  const song = catalog.get(id);
  if (!song?.local || !window.confirm('Remove this saved copy from this browser and from any playlists that use it? Your original file is not changed.')) return;
  try {
    await removeLocalTrack(id);
    if (current === id) resetPlayer();
    catalog.delete(id);
    for (const l of state.lists) l.songs = l.songs.filter(s => s !== id);
    save(); renderLibrary(); renderQueue(); $('chooseAudio').focus();
    notify('Removed the browser copy. Your original file was not changed.');
  } catch { notify('Could not remove the saved copy. Try again.'); }
}
function renderTimer() {
  if (!sleep) return;
  const r = sleep.now().remaining;
  const sec = Math.ceil(r / 1000);
  const t = r ? '☾ ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') : '';
  if ($('timer').textContent !== t) $('timer').textContent = t;
}
$('album').append(...[...new Set(songs.map(s => s.album)), localAlbum].map(a => new Option(a, a)));
const libraryReady = syncLocalLibrary().then(() => { renderLibrary(); renderQueue(); }).catch(() => {
  $('localMediaNote').textContent = 'Local storage is unavailable or full. Please check browser storage and try again.';
});
$('chooseAudio').addEventListener('click', () => $('audioFiles').click());
$('audioFiles').addEventListener('change', event => {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  void importFiles(files);
});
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
$('playList').addEventListener('click', () => playSong(selected().songs.find(id => catalog.has(id))));
$('prev').addEventListener('click', () => go(-1));
$('next').addEventListener('click', () => go(1));
audio.addEventListener('timeupdate', () => sleep?.check());
audio.addEventListener('play', () => { if (!audio.paused) sleepStopped = false; updateNavigation(); });
audio.addEventListener('pause', updateNavigation);
audio.addEventListener('ended', () => { updateNavigation(); sleep?.check(); if (!sleepStopped) go(1, true); });
audio.addEventListener('error', () => { if (current && !sleepStopped) notify('This song could not load. Try another one.'); });
sleep?.onExpire(() => {
  if (!current) return;
  sleepStopped = true; playRequest++;
  audio.pause();
  notify('Sleep timer ended. Playback paused.');
});
const tick = setInterval(renderTimer, 1000);
window.addEventListener('pagehide', event => { if (!event.persisted) { clearInterval(tick); if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl); } });
renderLists(); renderLibrary(); renderQueue(); renderTimer();

