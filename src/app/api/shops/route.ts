import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { admin } from '@/lib/supabase';
import { verifySession, SESSION_COOKIE } from '@/lib/session';

export const runtime = 'nodejs';

/** Add, edit, deactivate or delete a fulfilment shop. A shop that already has
 *  orders is deactivated rather than deleted, so those orders keep their shop. */
export async function POST(req: NextRequest) {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (session?.role !== 'manager') {
    return NextResponse.json({ error: 'manager only' }, { status: 403 });
  }

  const b = await req.json() as {
    id?: string; name?: string; region?: string; address?: string; phone?: string;
    receipt_name?: string; receipt_footer?: string;
    is_active?: boolean; delete_id?: string;
  };
  const db = admin();

  if (b.delete_id) {
    const { count } = await db.from('msgr_orders')
      .select('id', { count: 'exact', head: true }).eq('shop_id', b.delete_id);
    if (count && count > 0) {
      await db.from('msgr_shops').update({ is_active: false }).eq('id', b.delete_id);
      return NextResponse.json({ ok: true, deactivated: true, used: count });
    }
    await db.from('msgr_shops').delete().eq('id', b.delete_id);
    return NextResponse.json({ ok: true });
  }

  if (b.id && typeof b.is_active === 'boolean' && !b.name) {
    await db.from('msgr_shops').update({ is_active: b.is_active }).eq('id', b.id);
    return NextResponse.json({ ok: true });
  }

  if (!b.name?.trim()) {
    return NextResponse.json({ error: 'name is required' }, { status: 400 });
  }
  const row = {
    name: b.name.trim(),
    region: b.region?.trim() || null,
    address: b.address?.trim() || null,
    phone: b.phone?.trim() || null,
    receipt_name: b.receipt_name?.trim() || null,
    receipt_footer: b.receipt_footer?.trim() || null,
    is_active: b.is_active ?? true,
  };
  const q = b.id
    ? db.from('msgr_shops').update(row).eq('id', b.id)
    : db.from('msgr_shops').insert(row);
  const { error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
