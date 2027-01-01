import { NextRequest, NextResponse } from 'next/server';
import { fetchSellablePooled, fetchAll } from '@/lib/pos';
import { warehouses } from '@/lib/orders';
import { admin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// The POS catalogue, pooled across both warehouses, so an online order can
// name the product it is actually selling instead of a typed-in string.
//
// Every code that points at a product comes with it: the article number (SKU)
// and whatever is in product_barcodes — the supplier's barcode off the box,
// our own EDU sticker, the carton code. Staff scan what is in front of them,
// and only the showroom till knew about those codes until now.
export async function GET(req: NextRequest) {
  // Online orders do not ship from the showrooms: they ship from the online
  // warehouses (ONLINE_YGN, ONLINE_MDY). Which one is chosen on the order, so
  // the catalogue — and the stock figure on it — follows that choice. With no
  // choice yet, every warehouse is pooled so staff can still search.
  const picked = req.nextUrl.searchParams.get('store');
  const storeIds = picked
    ? [picked]
    : (await warehouses()).map((w) => w.id as string);
  if (!storeIds.length) return NextResponse.json({ items: [] });

  const [items, codes, ws] = await Promise.all([
    fetchSellablePooled(storeIds, 20000),
    fetchAll((a, b) => admin().from('product_barcodes')
      .select('product_id,variant_id,code').order('product_id').order('code').range(a, b)),
    // Only products that carry a wholesale price.
    fetchAll((a, b) => admin().from('products').select('id,wholesale_price')
      .gt('wholesale_price', 0).order('id').range(a, b)),
  ]);
  // Same rule as the POS wholesale till: per product, never for variants.
  const wholesale = new Map<string, number>(
    (ws ?? []).map((r) => [r.id as string, Number(r.wholesale_price)])
  );

  const key = (p: string, v: string | null) => `${p}:${v ?? 'base'}`;
  const byItem = new Map<string, string[]>();
  for (const c of codes ?? []) {
    const code = String(c.code ?? '').trim();
    if (!code) continue;
    // A code on the base product also finds its variants: the box is the same.
    const k = key(c.product_id as string, (c.variant_id as string) ?? null);
    byItem.set(k, [...(byItem.get(k) ?? []), code]);
  }

  return NextResponse.json({
    items: items
      .filter((p) => p.sku)
      .map((p) => ({
        product_id: p.product_id,
        variant_id: p.variant_id,
        label: p.display_name,
        sku: p.sku as string,
        price: p.price,
        wholesale_price: p.variant_id ? null : wholesale.get(p.product_id) ?? null,
        stock: p.stock_qty,
        codes: [
          ...(byItem.get(key(p.product_id, p.variant_id)) ?? []),
          ...(p.variant_id ? byItem.get(key(p.product_id, null)) ?? [] : []),
        ],
      })),
  });
}
