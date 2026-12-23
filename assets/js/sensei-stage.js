import { el, group } from './sensei-play-shared.js';

// Premium stage moments (PR B): animated leaderboard + step-by-step podium.
// Lazy-loaded so the guest join payload stays small. All animation is
// CSS/transform based and disabled under prefers-reduced-motion.

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const MEDALS = ['🥇', '🥈', '🥉'];

// Points count up from the previous score when we know it, else from 0.
// animate=false (same-beat refresh) lands on the final number instantly.
function countUp(node, to, format, from = 0, animate = true) {
  if (reduced() || !animate || to === from) { node.textContent = format(to); return; }
  node.textContent = format(from);
  const started = performance.now();
  const step = now => {
    if (!node.isConnected) return;
    const ratio = Math.min(1, (now - started) / 900);
    const eased = 1 - (1 - ratio) ** 3;
    node.textContent = format(Math.round(from + (to - from) * eased));
    if (ratio < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function moveBadge(entry, number) {
  const delta = (entry.prevRank ?? entry.rank) - entry.rank;
  if (!delta) return el('span', '—', { class: 'stage-move same', 'aria-hidden': 'true' });
  return el('span', (delta > 0 ? '▲' : '▼') + number(Math.abs(delta)),
    { class: 'stage-move ' + (delta > 0 ? 'up' : 'down'), 'aria-hidden': 'true' });
}

function rankRow(entry, { t, number, big, animate = true }) {
  const row = el('li', '', {
    class: 'stage-row' + (entry.rank <= 3 ? ' medal-' + entry.rank : '') +
      (entry.you ? ' you' : '') + (big ? ' big' : '')
  });
  row.style.setProperty('--i', entry.rank);
  const name = el('strong', entry.nickname, { class: 'stage-name' });
  if (entry.you) name.append(el('span', t('you'), { class: 'stage-you' }));
  if (entry.streak >= 2) {
    name.append(el('span', '🔥×' + number(entry.streak),
      { class: 'stage-flame', title: t('streak') }));
  }
  const score = el('span', '', { class: 'stage-score' });
  row.append(
    el('span', entry.rank <= 3 ? MEDALS[entry.rank - 1] : number(entry.rank),
      { class: 'stage-rank', 'aria-label': number(entry.rank) }),
    name, moveBadge(entry, number), score);
  countUp(score, entry.score, number, entry.prevScore ?? 0, animate);
  return row;
}

// Leaderboard moment: rows slide in staggered, top-3 medal highlighted,
// own row pinned below when outside the shown slice.
export function leaderboard({ ranks, ownEntry, t, number, big = false, animate = true }) {
  const list = el('ol', '', { class: 'play-ranks stage-board' + (big ? ' big' : '') });
  for (const entry of ranks) list.append(rankRow(entry, { t, number, big, animate }));
  const area = group('quiz-entry stage', el('h3', t('leaderboard'), { class: 'stage-title' }), list);
  if (ownEntry) {
    const pinned = el('ol', '', { class: 'play-ranks stage-board stage-pinned' + (big ? ' big' : '') });
    pinned.append(rankRow(ownEntry, { t, number, big, animate }));
    area.append(el('p', '⋯', { class: 'stage-gap', 'aria-hidden': 'true' }), pinned);
  }
  return area;
}

// Podium reveals 3rd → 2nd → 1st, one beat each, then the winner banner.
// All steps stay in the DOM (class-hidden) so layout/screen readers see the
// full result; onStep(place) lets the caller play drum/fanfare cues.
export function podium({ ranks, ownRank, host, t, number, big = false, onStep }) {
  const list = el('ol', '', { class: 'play-podium stage-podium' + (big ? ' big' : '') });
  const steps = [];
  for (const entry of ranks.slice(0, 3)) {
    const item = el('li', '', {
      class: 'stage-step medal-' + entry.rank + (entry.you ? ' you' : '')
    });
    const score = el('span', '', { class: 'stage-score' });
    item.append(el('span', MEDALS[entry.rank - 1], { class: 'stage-medal', 'aria-hidden': 'true' }),
      el('span', number(entry.rank), { class: 'stage-rank' }),
      el('strong', entry.nickname, { class: 'stage-name' }), score);
    if (entry.streak >= 2) {
      item.append(el('span', '🔥×' + number(entry.streak), { class: 'stage-flame' }));
    }
    list.append(item);
    steps.push({ entry, item, score });
  }
  const area = group('quiz-entry stage', el('h3', t('podium'), { class: 'stage-title' }), list);
  const banner = el('p', '', { class: 'stage-winner', role: 'status' });
  area.append(banner);

  const order = [...steps].sort((a, b) => b.entry.rank - a.entry.rank);
  const revealAll = () => {
    for (const { entry, item, score } of steps) {
      item.classList.add('shown');
      score.textContent = number(entry.score);
    }
    const winner = ranks[0];
    if (winner) {
      banner.textContent = !host && ownRank === 1
        ? '🏆 ' + t('youWon')
        : '🏆 ' + winner.nickname;
    }
  };
  if (reduced() || order.length < 2) { revealAll(); return area; }
  for (const { item } of steps) item.classList.add('waiting');
  // PR2 podium weight: 3rd at 0.8s, 2nd at 2.0s, winner at 3.4s.
  const stepTimes = [800, 2000, 3400];
  order.forEach(({ entry, item, score }, i) => {
    setTimeout(() => {
      if (!area.isConnected) return;
      item.classList.remove('waiting');
      item.classList.add('shown');
      countUp(score, entry.score, number, entry.prevScore ?? 0);
      onStep?.(entry.rank);
      if (i === order.length - 1) {
        const winner = ranks[0];
        if (winner) {
          banner.textContent = !host && ownRank === 1
            ? '🏆 ' + t('youWon')
            : '🏆 ' + winner.nickname;
          banner.classList.add('shown');
        }
        import('./sensei-celebration.js').then(({ celebrate }) => celebrate(area)).catch(() => {});
      }
    }, stepTimes[Math.min(i, stepTimes.length - 1)]);
  });
  return area;
}
