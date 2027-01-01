'use client';

export type StickerData = {
  ref_: string;
  name: string;
  phone: string;
  city?: string;
  address?: string;
  method: string;
  collect: string;
  delivery?: string;
  waybill?: string;
};

/**
 * The parcel sticker for the 80 x 50 mm label printer: who it goes to and
 * what the courier collects. It is its own small sheet, not a slice of the
 * card, so it always fills exactly one label.
 */
export function StickerPrint({ d }: { d: StickerData }) {
  function print() {
    // Print a copy that sits directly under <body>, with everything else
    // removed from the layout: a hidden page still takes up pages, and a
    // fixed element repeats on each of them (one label came out five times).
    const src = document.querySelector('.sticker-wrap');
    if (!src) return;
    const copy = src.cloneNode(true) as HTMLElement;
    copy.classList.add('sticker-print-root');
    document.body.appendChild(copy);
    const root = document.documentElement;
    const style = document.createElement('style');
    style.textContent = '@page { size: 80mm 50mm; margin: 0; }';
    document.head.appendChild(style);
    root.setAttribute('data-print-sticker', '');
    const clean = () => {
      root.removeAttribute('data-print-sticker');
      style.remove();
      copy.remove();
      window.removeEventListener('afterprint', clean);
    };
    window.addEventListener('afterprint', clean);
    window.print();
    setTimeout(clean, 20000);
  }

  return (
    <div className="space-y-2 print:space-y-0">
      <div className="flex justify-center print:hidden">
        <button className="btn text-xs" onClick={print}>Sticker 80 × 50 mm</button>
      </div>
      <div className="sticker-wrap mx-auto">
        <div className="sticker">
          <div className="st-head">
            <span>{d.ref_}</span>
            <span>{d.city || ''}</span>
          </div>
          <div className="st-name">{d.name}</div>
          <div className="st-phone">{d.phone}</div>
          {d.address ? <div className="st-addr">{d.address}</div> : null}
          <div className="st-rule" />
          {d.method ? <div className="st-method">{d.method}</div> : null}
          {d.delivery || d.waybill ? (
            <div className="st-ship">
              <span>{d.delivery ? `Delivery: ${d.delivery}` : ''}</span>
              <span>{d.waybill ? `Waybill: ${d.waybill}` : ''}</span>
            </div>
          ) : null}
          <div className="st-collect">{d.collect}</div>
        </div>
      </div>
    </div>
  );
}
