const timer = window.NoxisSleep;
const card = document.getElementById('noxisSleepCard');
const dialog = document.getElementById('noxisSleepDialog');
const form = document.getElementById('noxisSleepForm');
const minutes = document.getElementById('noxisSleepMinutes');
const cancel = document.getElementById('noxisSleepCancel');
const remaining = document.getElementById('noxisSleepRemaining');
const minuteHand = document.getElementById('noxisSleepMinuteHand');
const secondHand = document.getElementById('noxisSleepSecondHand');
let renderedSeconds = null;
const status = document.getElementById('noxisSleepStatus');
let refresh = null;
function render() {
  const state = timer.now();
  cancel.disabled = !state.deadline;
  const preselection = Math.max(0, Math.min(720, minutes.valueAsNumber || 0));
  const seconds = state.deadline ? Math.ceil(state.remaining / 1000) : Math.floor(preselection) * 60;
  if (seconds === renderedSeconds) return;
  renderedSeconds = seconds;
  const two = n => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  remaining.textContent = (hours ? two(hours) + ':' : '') + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
  // A countdown falls, but on a dial clockwise is positive.
  minuteHand.setAttribute('transform', 'rotate(' + (-(seconds % 3600) / 10) + ' 150 100)');
  secondHand.setAttribute('transform', 'rotate(' + (-(seconds % 60) * 6) + ' 150 100)');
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
minutes.addEventListener('input', render);
window.addEventListener('storage', () => { if (dialog.open) render(); });

if (new URLSearchParams(location.search).get('open') === 'sleep-timer') card.click();
