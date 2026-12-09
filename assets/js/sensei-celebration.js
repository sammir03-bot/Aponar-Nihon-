export function celebrate(area) {
  if (!area.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const confetti = document.createElement('div');
  confetti.className = 'play-confetti';
  confetti.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 12; i++) {
    const piece = document.createElement('i');
    piece.style.setProperty('--angle', (i * 30) + 'deg');
    confetti.append(piece);
  }
  area.append(confetti);
}
