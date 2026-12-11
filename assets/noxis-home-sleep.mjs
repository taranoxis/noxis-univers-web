const card = document.getElementById('noxisSleepCard');
const dialog = document.getElementById('noxisSleepDialog');
const song = document.getElementById('noxisSleepSong');
const duration = document.getElementById('noxisSleepDuration');
const audio = document.getElementById('noxisSleepAudio');
const remaining = document.getElementById('noxisSleepRemaining');
const status = document.getElementById('noxisSleepStatus');
const allowed = new Set(['15', '30', '45', '60']);
const publicTracks = new Set(Array.from(song.options, option => option.value));
let deadline = 0;
let pulse = null;
function clearClock() {
  deadline = 0;
  if (pulse !== null) clearInterval(pulse);
  pulse = null;
}
function tick() {
  if (!deadline) return;
  const delta = deadline - Date.now();
  if (delta <= 0) {
    clearClock();
    audio.pause();
    remaining.textContent = '';
    status.textContent = 'Sleep timer ended. Playback paused.';
    return;
  }
  const seconds = Math.ceil(delta / 1000);
  remaining.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' remaining';
}
function start() {
  if (!allowed.has(duration.value) || deadline) return;
  deadline = Date.now() + Number(duration.value) * 60000;
  pulse = setInterval(tick, 500);
  tick();
}
function resetTimer() {
  clearClock();
  remaining.textContent = duration.value === 'end' ? 'Stops at the end of this song.' : '';
  status.textContent = '';
  if (!audio.paused && !audio.ended) start();
}
function loadSong() {
  const path = song.value;
  if (publicTracks.has(path) && audio.getAttribute('src') !== path) audio.setAttribute('src', path);
}
card.addEventListener('click', () => {
  if (dialog.open) return;
  loadSong();
  resetTimer();
  dialog.showModal();
});
dialog.querySelector('.sleep-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  audio.pause();
  clearClock();
  remaining.textContent = '';
  status.textContent = '';
});
song.addEventListener('change', () => {
  audio.pause();
  loadSong();
  resetTimer();
});
duration.addEventListener('change', resetTimer);
audio.addEventListener('play', () => {
  status.textContent = '';
  if (deadline) tick();
  else start();
});
audio.addEventListener('ended', () => {
  if (deadline && Date.now() >= deadline) { tick(); return; }
  if (deadline && allowed.has(duration.value) && dialog.open) {
    song.selectedIndex = (song.selectedIndex + 1) % song.options.length;
    loadSong();
    audio.play().catch(() => {
      clearClock();
      remaining.textContent = '';
      status.textContent = 'Press Play to continue.';
    });
    return;
  }
  clearClock();
  remaining.textContent = '';
  if (duration.value === 'end') status.textContent = 'Playback finished.';
});
audio.addEventListener('timeupdate', tick);
document.addEventListener('visibilitychange', tick);
window.addEventListener('pageshow', tick);
