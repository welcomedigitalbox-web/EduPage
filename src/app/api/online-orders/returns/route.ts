import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifySession, SESSION_COOKIE } from '@/lib/session';
import { createReturn, restockReturn, ReturnInput } from '@/lib/returns';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return NextResponse.json({ error: 'not signed in' }, { status: 401 });

  const body = await req.json() as ReturnInput & { restock_id?: string };
  if (body.restock_id) {
    try {
      return NextResponse.json({ ok: true, restock: await restockReturn(body.restock_id) });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
  }
  try {
    const out = await createReturn(body, { id: session.uid, name: session.name || session.email });
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
