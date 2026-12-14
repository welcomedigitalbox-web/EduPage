'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { APP_URL } from '@/lib/apps';

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  role: 'agent' | 'manager';
  manual?: boolean;
  department?: string | null;
  job?: string | null;
}

export interface Candidate {
  id: string;
  email: string | null;
  role: string | null;
  department: string | null;
  name?: string | null;
  store_id?: string | null;
  reports_to?: string | null;
}

export interface UserLabels {
  email: string;
  name: string;
  role: string;
  agent: string;
  manager: string;
  agentHint: string;
  managerHint: string;
}

const CHIP = 'rounded border px-2 py-0.5 text-xs';

/** Department first, then the job title — the shape people actually think in. */
function group<T extends { department?: string | null; role?: string | null }>(rows: T[]) {
  const out = new Map<string, Map<string, T[]>>();
  for (const r of rows) {
    const dep = r.department?.trim() || '—';
    const job = r.role?.trim() || '—';
    if (!out.has(dep)) out.set(dep, new Map());
    const jobs = out.get(dep)!;
    if (!jobs.has(job)) jobs.set(job, []);
    jobs.get(job)!.push(r);
  }
  return [...out.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dep, jobs]) => ({
      dep,
      jobs: [...jobs.entries()].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([job, people]) => ({ job, people })),
      count: [...jobs.values()].reduce((s, p) => s + p.length, 0),
    }));
}

// Who can open EduPage, and as what. The job someone holds on the POS
// decides this by default; the controls here record the exceptions, so a
// cashier can be let in for Messenger without changing what she is on the
// POS, and someone can be kept out without taking her job away.
export function UserList({
  users, meId, labels, candidates = [],
}: { users: UserRow[]; meId: string; labels: UserLabels; candidates?: Candidate[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [as, setAs] = useState<'agent' | 'manager'>('agent');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());

  const here = new Map(candidates.map((c) => [c.id, c]));
  const inApp = new Set(users.map((u) => u.id));
  const rest = candidates.filter((c) => !inApp.has(c.id) && c.email);

  const match = (c: Candidate) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [c.email, c.name, c.role, c.department]
      .some((v) => (v ?? '').toLowerCase().includes(s));
  };
  const groups = useMemo(() => group(rest.filter(match)), [rest, q]);

  async function set(userId: string, access: string) {
    setBusy(userId); setErr('');
    try {
      const r = await fetch('/api/users/access', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId, access }),
      });
      if (!r.ok) throw new Error((await r.json())?.error || r.statusText);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function addPicked() {
    if (!picked.size) return;
    setBusy('bulk'); setErr('');
    try {
      const r = await fetch('/api/users/access', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userIds: [...picked], access: as }),
      });
      if (!r.ok) throw new Error((await r.json())?.error || r.statusText);
      setPicked(new Set());
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const toggleMany = (ids: string[], on: boolean) => setPicked((p) => {
    const n = new Set(p);
    for (const id of ids) { if (on) n.add(id); else n.delete(id); }
    return n;
  });
  const toggleOpen = (k: string) => setOpen((p) => {
    const n = new Set(p);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });

  const managers = users.filter((u) => u.role === 'manager');
  const agents = users.filter((u) => u.role === 'agent');

  const Group = ({ title, hint, rows }: { title: string; hint: string; rows: UserRow[] }) => {
    const withJob = rows.map((u) => ({
      ...u,
      department: u.department ?? here.get(u.id)?.department ?? null,
      role: here.get(u.id)?.role ?? null,
    }));
    return (
      <div className="space-y-2">
        <div>
          <h2 className="text-sm font-medium">{title} <span className="text-muted">({rows.length})</span></h2>
          <p className="text-xs text-muted">{hint}</p>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">—</p>
        ) : (
          <div className="space-y-2">
            {group(withJob).map((g) => (
              <div key={g.dep} className="rounded-lg border border-edge">
                <div className="flex items-baseline justify-between gap-2 border-b border-edge px-2 py-1.5 text-xs">
                  <span className="font-medium">{g.dep}</span>
                  <span className="text-muted">{g.count}</span>
                </div>
                <ul className="divide-y divide-edge">
                  {g.jobs.flatMap((j) => j.people).map((u) => (
                    <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
                      <span className="min-w-0">
                        {u.name || u.email}
                        {u.id === meId && <span className="ml-2 text-xs text-muted">(you)</span>}
                        {u.manual && <span className="ml-2 text-xs text-muted">· set by hand</span>}
                        <span className="block text-[11px] text-muted">
                          {[u.email, here.get(u.id)?.role].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        <button
                          onClick={() => set(u.id, u.role === 'agent' ? 'manager' : 'agent')}
                          disabled={busy === u.id}
                          className="text-xs underline disabled:opacity-40"
                        >
                          {u.role === 'agent' ? labels.manager : labels.agent}
                        </button>
                        {u.manual ? (
                          <button onClick={() => set(u.id, 'auto')} disabled={busy === u.id}
                            className="text-xs underline disabled:opacity-40">Reset</button>
                        ) : null}
                        <button onClick={() => set(u.id, 'none')}
                          disabled={busy === u.id || u.id === meId}
                          className="text-xs text-red-500 underline disabled:opacity-40">Remove</button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <Group title={labels.manager} hint={labels.managerHint} rows={managers} />
      <Group title={labels.agent} hint={labels.agentHint} rows={agents} />

      {rest.length > 0 && (
        <div className="space-y-2 rounded-lg border border-edge p-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, job, department…"
              className="min-w-0 flex-1 rounded border border-edge bg-transparent px-2 py-1 text-sm"
            />
            <select value={as} onChange={(e) => setAs(e.target.value as 'agent' | 'manager')}
              className="rounded border border-edge bg-transparent px-2 py-1 text-sm">
              <option value="agent">{labels.agent}</option>
              <option value="manager">{labels.manager}</option>
            </select>
            <button onClick={addPicked} disabled={!picked.size || busy !== ''}
              className="rounded bg-blue-600 px-3 py-1 text-sm text-white disabled:opacity-40">
              Add {picked.size || ''}
            </button>
          </div>

          <div className="max-h-96 space-y-1 overflow-y-auto">
            {groups.map((g) => {
              const ids = g.jobs.flatMap((j) => j.people.map((p) => p.id));
              const all = ids.every((id) => picked.has(id));
              const isOpen = open.has(g.dep) || q.trim() !== '';
              return (
                <div key={g.dep} className="rounded border border-edge">
                  <div className="flex items-center gap-2 px-2 py-1.5 text-xs">
                    <input type="checkbox" checked={all}
                      onChange={(e) => toggleMany(ids, e.target.checked)} />
                    <button className="flex-1 text-left font-medium"
                      onClick={() => toggleOpen(g.dep)}>
                      {g.dep} <span className="text-muted">({g.count})</span>
                    </button>
                    <span className="text-muted">{isOpen ? '▾' : '▸'}</span>
                  </div>
                  {isOpen && (
                    <div className="border-t border-edge">
                      {g.jobs.map((j) => {
                        const jIds = j.people.map((p) => p.id);
                        const jAll = jIds.every((id) => picked.has(id));
                        return (
                          <div key={j.job} className="px-2 py-1">
                            <label className="flex items-center gap-2 text-[11px] text-muted">
                              <input type="checkbox" checked={jAll}
                                onChange={(e) => toggleMany(jIds, e.target.checked)} />
                              <span className={CHIP + ' border-edge'}>{j.job}</span>
                              <span>{j.people.length}</span>
                            </label>
                            <ul className="ml-5 mt-1 space-y-0.5">
                              {j.people.map((c) => (
                                <li key={c.id}>
                                  <label className="flex items-center gap-2 text-sm">
                                    <input type="checkbox" checked={picked.has(c.id)}
                                      onChange={() => toggle(c.id)} />
                                    <span className="min-w-0 truncate">
                                      {c.name || c.email}
                                      {c.name && (
                                        <span className="ml-2 text-[11px] text-muted">{c.email}</span>
                                      )}
                                    </span>
                                  </label>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {!groups.length && <p className="p-2 text-sm text-muted">—</p>}
          </div>
        </div>
      )}

      {err && <p className="text-xs text-red-500">{err}</p>}

      <p className="text-xs text-muted">
        Accounts themselves are created on the POS.{' '}
        <a href={`${APP_URL.pos}/admin/users`} className="underline">
          Open user management
        </a>
      </p>
    </div>
  );
}
