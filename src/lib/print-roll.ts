/**
 * Print a receipt on a till roll with no paper wasted.
 *
 * `size: 80mm auto` is not understood by every Chrome / printer-driver pair:
 * when it is dropped, the page falls back to the driver's own paper size,
 * which on a thermal printer is a roll thousands of mm long — the printer then
 * feeds a metre of blank paper. So the height is written as a real number.
 *
 * It is measured with the sheet temporarily set to its printed width (80mm
 * wide, 4mm padding). Measuring it at screen width is what made an earlier
 * version too short, and the slip printed over itself.
 */
export function printRoll(targetId: string, widthMm = 80) {
  const el = document.getElementById(targetId);
  if (!el) { window.print(); return; }

  const PX_PER_MM = 96 / 25.4;
  const saved = el.getAttribute('style');
  el.style.width = `${widthMm}mm`;
  el.style.boxSizing = 'border-box';
  el.style.padding = '4mm';
  const px = el.getBoundingClientRect().height;
  if (saved === null) el.removeAttribute('style'); else el.setAttribute('style', saved);

  // Slack for fonts and line breaks that settle differently on paper. A slip
  // cut a line short is worse than a few spare millimetres of roll.
  const heightMm = Math.ceil((px / PX_PER_MM) * 1.06) + 6;

  const style = document.createElement('style');
  style.setAttribute('data-print-roll', '');
  style.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
  document.head.appendChild(style);

  const clean = () => { style.remove(); window.removeEventListener('afterprint', clean); };
  window.addEventListener('afterprint', clean);
  window.print();
  // Safari and some Windows builds never fire afterprint.
  setTimeout(clean, 20000);
}
