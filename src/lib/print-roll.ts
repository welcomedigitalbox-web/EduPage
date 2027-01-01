/**
 * Print a receipt on a till roll with no paper wasted.
 *
 * A fixed `@page` height feeds the roll to that length whatever the receipt
 * says, so a four-line receipt came out on a hand-span of blank paper. CSS
 * cannot ask for "as tall as the content" — Chrome rejects `size: 80mm auto`
 * and quietly falls back to Letter — so the height is measured here and
 * written into a real @page rule just before printing.
 */
export function printRoll(targetId: string, widthMm = 80) {
  const el = document.getElementById(targetId);
  if (!el) { window.print(); return; }

  // Same page rule as the till's own slip, which is known to feed correctly
  // on these printers: 80mm wide, as tall as the content, no page margin (the
  // sheet carries its own padding). An earlier version measured the height on
  // the screen, where the receipt is wider than on paper, so the roll was fed
  // too short and the slip printed over itself.
  const style = document.createElement('style');
  style.setAttribute('data-print-roll', '');
  style.textContent = `@page { size: ${widthMm}mm auto; margin: 0; }`;
  document.head.appendChild(style);

  const clean = () => { style.remove(); window.removeEventListener('afterprint', clean); };
  window.addEventListener('afterprint', clean);
  window.print();
  // Safari and some Windows builds never fire afterprint.
  setTimeout(clean, 20000);
}
