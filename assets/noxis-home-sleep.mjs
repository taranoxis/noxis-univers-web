const timer = window.NoxisSleep;
const card = document.getElementById('noxisSleepCard');
const dialog = document.getElementById('noxisSleepDialog');
const form = document.getElementById('noxisSleepForm');
const minutes = document.getElementById('noxisSleepMinutes');
const cancel = document.getElementById('noxisSleepCancel');
const remaining = document.getElementById('noxisSleepRemaining');
const hourHand = document.getElementById('noxisSleepHourHand');
const minuteHand = document.getElementById('noxisSleepMinuteHand');
const secondHand = document.getElementById('noxisSleepSecondHand');
let renderedSeconds = null;
let renderedRunning = null;
const status = document.getElementById('noxisSleepStatus');
let refresh = null;
function render() {
  const state = timer.now();
  cancel.disabled = !state.deadline;
  const preselection = Math.max(0, Math.min(720, minutes.valueAsNumber || 0));
  const seconds = state.deadline ? Math.ceil(state.remaining / 1000) : Math.floor(preselection) * 60;
  const running = Boolean(state.deadline);
  if (seconds === renderedSeconds && running === renderedRunning) return;
  renderedSeconds = seconds;
  renderedRunning = running;
  dialog.classList.toggle('is-running', running);
  const two = n => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  remaining.textContent = (hours ? two(hours) + ':' : '') + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
  // The cutouts start at their original angles around the fixed sigil.
  // Countdown angles advance clockwise as remaining time decreases.
  if (!running) {
    for (const hand of [hourHand, minuteHand, secondHand]) hand.removeAttribute('transform');
    return;
  }
  hourHand.setAttribute('transform', 'rotate(' + (62.3 - (seconds % 43200) / 120) + ' 626 571)');
  minuteHand.setAttribute('transform', 'rotate(' + (-61.7 - (seconds % 3600) / 10) + ' 626 571) translate(626 571) scale(.90) translate(-626 -571)');
  secondHand.setAttribute('transform', 'rotate(' + (-180 - (seconds % 60) * 6) + ' 626 571)');
}
card.addEventListener('click', () => {
  if (dialog.open) return;
  for (const art of dialog.querySelectorAll('[data-clock-src]')) {
    art.setAttribute('href', art.dataset.clockSrc);
    delete art.dataset.clockSrc;
  }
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

