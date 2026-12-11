const timer = window.NoxisSleep;
const card = document.getElementById('noxisSleepCard');
const dialog = document.getElementById('noxisSleepDialog');
const form = document.getElementById('noxisSleepForm');
const minutes = document.getElementById('noxisSleepMinutes');
const cancel = document.getElementById('noxisSleepCancel');
const remaining = document.getElementById('noxisSleepRemaining');
const status = document.getElementById('noxisSleepStatus');
let refresh = null;
function render() {
  const state = timer.now();
  cancel.disabled = !state.deadline;
  if (!state.remaining) {
    remaining.textContent = state.deadline ? 'Timer ended.' : 'Timer off.';
    return;
  }
  const seconds = Math.ceil(state.remaining / 1000);
  remaining.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' remaining';
}
card.addEventListener('click', () => {
  if (dialog.open) return;
  render();
  dialog.showModal();
  refresh = setInterval(render, 500);
});
dialog.querySelector('.sleep-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { clearInterval(refresh); refresh = null; });
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!timer.start(minutes.valueAsNumber)) return;
  status.textContent = 'NOXIS Sleep Timer started.';
  render();
});
cancel.addEventListener('click', () => {
  timer.cancel();
  status.textContent = 'NOXIS Sleep Timer turned off.';
  render();
});
timer.onExpire(() => { status.textContent = 'NOXIS Sleep Timer ended.'; });
window.addEventListener('storage', () => { if (dialog.open) render(); });

if (new URLSearchParams(location.search).get('open') === 'sleep-timer') card.click();
