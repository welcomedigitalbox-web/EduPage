/**
 * Print a receipt on a till roll with no paper wasted.
 *
 * A fixed `@page` height feeds the roll to that length whatever the receipt
 * says, so a four-line receipt came out on a hand-span of blank paper. CSS
 * cannot ask for "as tall as the content" — Chrome rejects `size: 80mm auto`
 * and quietly falls back to Letter — so the height is measured here and
 * written into a real @page rule just before printing.
 */
export function printRoll(targetId: string, widthMm = 80, marginMm = 3) {
  const el = document.getElementById(targetId);
  if (!el) { window.print(); return; }

  const PX_PER_MM = 96 / 25.4;
  // A little slack: fonts and line-breaks settle differently on paper, and a
  // receipt cut one line short is worse than two more millimetres of roll.
  const heightMm = Math.ceil(el.scrollHeight / PX_PER_MM) + marginMm * 2 + 4;

  const style = document.createElement('style');
  style.setAttribute('data-print-roll', '');
  style.textContent =
    `@media print { @page { size: ${widthMm}mm ${heightMm}mm; margin: ${marginMm}mm; } }`;
  document.head.appendChild(style);

  const clean = () => { style.remove(); window.removeEventListener('afterprint', clean); };
  window.addEventListener('afterprint', clean);
  window.print();
  // Safari and some Windows builds never fire afterprint.
  setTimeout(clean, 20000);
}
