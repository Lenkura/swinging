import { ACT_NAMES } from './levels.js';
import { setMuted, isMuted } from './audio.js';

const resultPanel = document.getElementById('result-panel');
const resultOutcome = document.getElementById('result-outcome');
const resultStars = document.getElementById('result-stars');
const resultScore = document.getElementById('result-score');
const retryBtn = document.getElementById('retry-btn');
const nextBtn = document.getElementById('next-btn');
const lsBtn = document.getElementById('ls-btn');
const hintText = document.getElementById('hint-text');
const ratPicker = document.getElementById('rat-picker');
const startBtn = document.getElementById('start-btn');
const ratBtns = document.querySelectorAll('.rat-btn');
const lsPanel = document.getElementById('level-select');
const lsGrid = document.getElementById('ls-grid');
const muteBtn = document.getElementById('mute-btn');
const pickerBackBtn = document.getElementById('picker-back-btn');

// The icons are drawn, not emoji: an emoji looks different on every system.
const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.5"/><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" fill="currentColor"/></svg>';

/** `n` of three stars: the earned ones gold in ink outline, the rest hollow. */
function starsHtml(n) {
  return `<span class="star-on">${'★'.repeat(n)}</span><span class="star-off">${'☆'.repeat(3 - n)}</span>`;
}

let selectedVariant = 'standard';
let scoreInterval = null;
const callbacks = { start: null, retry: null, next: null, variantChange: null, levelSelect: null, levelSelectBack: null };

export function init() {
  ratBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      ratBtns.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      selectedVariant = btn.dataset.type;
      if (callbacks.variantChange) callbacks.variantChange(selectedVariant);
    });
  });

  startBtn.addEventListener('click', () => {
    if (callbacks.start) callbacks.start(selectedVariant);
  });

  retryBtn.addEventListener('click', () => {
    if (callbacks.retry) callbacks.retry();
  });

  nextBtn.addEventListener('click', () => {
    if (callbacks.next) callbacks.next();
  });

  lsBtn.addEventListener('click', () => {
    if (callbacks.levelSelectBack) callbacks.levelSelectBack();
  });

  // The picker's own way back, so choosing another level does not take a run.
  pickerBackBtn.addEventListener('click', () => {
    if (callbacks.levelSelectBack) callbacks.levelSelectBack();
  });

  // A toggle keeps one label and reports its state through aria-pressed, so a
  // screen reader says "Mute sound, pressed". style.css picks the icon by it.
  const syncMute = () => muteBtn.setAttribute('aria-pressed', String(isMuted()));
  syncMute();
  muteBtn.addEventListener('click', () => {
    setMuted(!isMuted());
    syncMute();
  });
}

export function onStart(fn) { callbacks.start = fn; }
export function onRetry(fn) { callbacks.retry = fn; }
export function onNext(fn) { callbacks.next = fn; }
export function onVariantChange(fn) { callbacks.variantChange = fn; }
export function onLevelSelect(fn) { callbacks.levelSelect = fn; }
export function onLevelSelectBack(fn) { callbacks.levelSelectBack = fn; }

export function buildLevelSelect(levels, progress) {
  const unlockedLevel = progress.unlockedLevel || 1;
  const highScores = progress.highScores || {};
  lsGrid.innerHTML = '';

  let currentAct = null;
  for (const level of levels) {
    if (level.act !== currentAct) {
      currentAct = level.act;
      const header = document.createElement('div');
      header.className = 'ls-act-header';
      header.textContent = `ACT ${currentAct} — ${ACT_NAMES[currentAct] || ''}`;
      lsGrid.appendChild(header);
    }

    const unlocked = level.id <= unlockedLevel;
    const score = highScores[level.id] || 0;
    const par = level.pushParScore || level.parScore;
    const stars = score >= par ? 3 : score >= par * 0.6 ? 2 : score > 0 ? 1 : 0;
    const card = document.createElement('button');
    card.className = 'ls-card';
    card.disabled = !unlocked;
    card.dataset.id = level.id;
    card.innerHTML = unlocked
      ? `<span class="ls-num">LEVEL ${level.id}</span>
         <span class="ls-name">${level.name}</span>
         <span class="ls-stars">${stars ? starsHtml(stars) : '—'}</span>
         <span class="ls-score">${score > 0 ? score.toLocaleString() : 'Not played'}</span>`
      : `<span class="ls-num">LEVEL ${level.id}</span>
         <span class="ls-name">${level.name}</span>
         <span class="ls-lock">${LOCK_ICON}</span>`;
    card.addEventListener('click', () => {
      if (callbacks.levelSelect) callbacks.levelSelect(level.id);
    });
    lsGrid.appendChild(card);
  }
}

export function showLevelSelect() { lsPanel.classList.remove('hidden'); ratPicker.style.display = 'none'; }
export function hideLevelSelect() { lsPanel.classList.add('hidden'); }

export function showPicker() {
  ratPicker.style.display = 'flex';
}

export function hidePicker() {
  ratPicker.style.display = 'none';
}

export function setHint(text) {
  hintText.textContent = text || '';
}

export function showResult(outcome, score, parScore, actClear = false, gameClear = false) {
  resultPanel.classList.remove('hidden');

  let outcomeText, outcomeClass;
  if (gameClear) {
    outcomeText = 'ALL SMASHED!';
    outcomeClass = 'outcome-gameclear';
  } else if (actClear) {
    outcomeText = 'ACT CLEAR!';
    outcomeClass = 'outcome-actclear';
  } else {
    const texts = { SHATTER: 'SMASHED!', CRACK: 'CRACKED!', SURVIVE: 'BOUNCED OFF.', FAILED: 'TAIL CUT!' };
    const classes = { SHATTER: 'outcome-shatter', CRACK: 'outcome-crack', SURVIVE: 'outcome-survive', FAILED: 'outcome-failed' };
    outcomeText = texts[outcome] || 'Unknown';
    outcomeClass = classes[outcome] || '';
  }
  resultOutcome.textContent = outcomeText;
  resultOutcome.className = outcomeClass;

  // A failed run scores nothing, so stars would be a lie - the game's only
  // losing outcome should not hand out a one-star consolation.
  resultStars.innerHTML = outcome === 'FAILED'
    ? '—'
    : starsHtml(score >= parScore ? 3 : score >= parScore * 0.6 ? 2 : 1);

  // Animate score count-up
  if (scoreInterval) clearInterval(scoreInterval);
  let displayed = 0;
  const step = Math.ceil(score / 30);
  resultScore.textContent = '0';
  scoreInterval = setInterval(() => {
    displayed = Math.min(displayed + step, score);
    resultScore.textContent = displayed.toLocaleString();
    if (displayed >= score) clearInterval(scoreInterval);
  }, 20);
}

export function setNextVisible(visible) {
  if (visible) nextBtn.classList.remove('hidden');
  else nextBtn.classList.add('hidden');
}

// Called once the result panel's buttons are settled: puts keyboard focus on
// the action a player most likely wants - Next when it is offered, else Retry -
// so Enter continues, and a screen reader announces the dialog by its title.
export function focusResultAction() {
  (nextBtn.classList.contains('hidden') ? retryBtn : nextBtn).focus();
}

export function hideResult() {
  resultPanel.classList.add('hidden');
}

export function getSelectedVariant() { return selectedVariant; }
