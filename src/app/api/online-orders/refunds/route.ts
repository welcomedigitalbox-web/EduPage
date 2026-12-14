import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { admin } from '@/lib/supabase';
import { verifySession, SESSION_COOKIE } from '@/lib/session';
import { createRefundRequest, RefundInput } from '@/lib/returns';

export const runtime = 'nodejs';

/**
 * Staff raise refund requests here; they do not pay them. Paying is the
 * finance app's job, and it is a payment — a negative row in
 * msgr_order_payments — which is why this route refuses to touch the money.
 * The one exception is marking a request rejected, which moves no money.
 */
export async function POST(req: NextRequest) {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return NextResponse.json({ error: 'not signed in' }, { status: 401 });

  const b = await req.json() as RefundInput & { reject_id?: string; decision_note?: string };

  if (b.reject_id) {
    if (session.role !== 'manager') {
      return NextResponse.json({ error: 'not allowed' }, { status: 403 });
    }
    const { error } = await admin().from('msgr_refund_requests').update({
      status: 'rejected',
      decided_by_name: session.name || session.email,
      decided_at: new Date().toISOString(),
      decision_note: b.decision_note?.trim() || null,
    }).eq('id', b.reject_id).eq('status', 'pending');
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  try {
    const out = await createRefundRequest(b, { id: session.uid, name: session.name || session.email });
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
