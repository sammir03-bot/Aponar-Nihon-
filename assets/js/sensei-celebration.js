// PR2 podium confetti: 72 pieces over ~2s, varied fall/spin via CSS vars.
// Reduced-motion: no confetti at all (winner banner still shows).
export function celebrate(area) {
  if (!area.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const confetti = document.createElement('div');
  confetti.className = 'play-confetti';
  confetti.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 72; i++) {
    const piece = document.createElement('i');
    piece.style.setProperty('--x', (Math.random() * 96 + 2).toFixed(1) + '%');
    piece.style.setProperty('--drift', (Math.random() * 7 - 3.5).toFixed(2) + 'rem');
    piece.style.setProperty('--spin', Math.round(360 + Math.random() * 540) + 'deg');
    piece.style.setProperty('--delay', (Math.random() * 0.55).toFixed(2) + 's');
    piece.style.setProperty('--fall', (1.5 + Math.random() * 0.7).toFixed(2) + 's');
    confetti.append(piece);
  }
  area.append(confetti);
  setTimeout(() => confetti.remove(), 3200);
}
