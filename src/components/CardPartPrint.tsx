'use client';
import { printRoll } from '@/lib/print-roll';

/**
 * Print one block of the internal card on its own — the packing slip goes in
 * the box, the payment block goes to finance, and neither needs the other.
 *
 * The other blocks are hidden on screen for the moment the print runs, not
 * only in print CSS: the roll is sized by measuring the card, so what is
 * measured has to be what is printed.
 */
export function CardPartPrint({ titles, label }: { titles: string[]; label: string }) {
  function printParts(picked: number[]) {
    const card = document.getElementById('order-card');
    if (!card) return;
    const parts = Array.from(
      card.querySelectorAll<HTMLElement>('[data-card-part]'),
    );
    const was = parts.map((el) => el.style.display);
    parts.forEach((el, idx) => { el.style.display = picked.includes(idx) ? '' : 'none'; });

    const restore = () => {
      parts.forEach((el, idx) => { el.style.display = was[idx]; });
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    printRoll('order-card');
    setTimeout(restore, 20000);
  }

  return (
    <div className="flex flex-wrap justify-center gap-2 print:hidden">
      <span className="self-center text-[11px] text-muted">{label}</span>
      {titles.map((t, i) => (
        <button key={t} className="btn text-xs" onClick={() => printParts([i])}>{t}</button>
      ))}
      {/* Customer + Payment belong on one slip: the parcel label and what to collect. */}
      {titles.length >= 3 && (
        <button className="btn text-xs" onClick={() => printParts([1, 2])}>
          {titles[1]} + {titles[2]}
        </button>
      )}
    </div>
  );
}
