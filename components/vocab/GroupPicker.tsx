'use client';

/* Multi-level, multi-group picker for vocabulary, shared by the vocab card
   pages and the vocab quiz. A selection is simply a set of group (category)
   ids; the level chips and the per-level "Alle / Keine" buttons are shortcuts
   that tick or clear a whole level at once. */

import { useMemo, useState } from 'react';

export type Level = 'A1' | 'A2' | 'B1' | 'B2';
export const LEVELS: Level[] = ['A1', 'A2', 'B1', 'B2'];

export const LEVEL_COLOR: Record<Level, string> = {
  A1: '#15803d', A2: '#1d4ed8', B1: '#7c3aed', B2: '#b45309',
};

export interface PickerGroup {
  id: string;
  emoji: string;
  title: string;
  level: Level;
  entries: readonly unknown[];
}

/* Title Case label without a trailing "(A1)"-style level tag (matches the old per-page labels) */
const toTitleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
export const groupLabel = (title: string) => toTitleCase(title.replace(/\s*\((?:A[12]|B[12])\)/g, ''));

export function groupsByLevel<G extends PickerGroup>(groups: readonly G[]): Record<Level, G[]> {
  const out: Record<Level, G[]> = { A1: [], A2: [], B1: [], B2: [] };
  groups.forEach(g => { if (out[g.level]) out[g.level].push(g); });
  return out;
}

/** Levels that have at least one selected group, in CEFR order */
export function selectedLevels(groups: readonly PickerGroup[], selected: ReadonlySet<string>): Level[] {
  return LEVELS.filter(l => groups.some(g => g.level === l && selected.has(g.id)));
}

/** Short human label for a selection, e.g. "Familie", "Alle Gruppen · A1 + A2", "5 Gruppen · B1" */
export function describeSelection(groups: readonly PickerGroup[], selected: ReadonlySet<string>): string {
  const chosen = groups.filter(g => selected.has(g.id));
  if (chosen.length === 0) return 'Keine Gruppe gewählt';
  if (chosen.length === 1) return groupLabel(chosen[0].title);
  const levels = selectedLevels(groups, selected);
  const whole = levels.every(l => groups.filter(g => g.level === l).every(g => selected.has(g.id)));
  return `${whole ? 'Alle Gruppen' : `${chosen.length} Gruppen`} · ${levels.join(' + ')}`;
}

/** Stable short key for a selection (used to remember progress per selection) */
export function selectionKey(selected: ReadonlySet<string>): string {
  const s = Array.from(selected).sort().join(',');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${selected.size}_${(h >>> 0).toString(36)}`;
}

/** Read a stored list of group ids (null when nothing usable is stored) */
export function readStoredSelection(key: string): string[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch { return null; }
}

export function storeSelection(key: string, selected: ReadonlySet<string>) {
  try { localStorage.setItem(key, JSON.stringify(Array.from(selected))); } catch { /* ignore */ }
}

function withIds(selected: ReadonlySet<string>, ids: string[], on: boolean): Set<string> {
  const next = new Set(selected);
  ids.forEach(id => (on ? next.add(id) : next.delete(id)));
  return next;
}

interface PickerProps {
  groups: readonly PickerGroup[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

/* ── Level chips: one tap ticks every group of a level, a second tap clears it ── */
export function LevelChips({ groups, selected, onChange }: PickerProps) {
  const byLevel = useMemo(() => groupsByLevel(groups), [groups]);
  return (
    <>
      {LEVELS.filter(l => byLevel[l].length).map(l => {
        const ids = byLevel[l].map(g => g.id);
        const n = ids.filter(id => selected.has(id)).length;
        const full = n === ids.length;
        const color = LEVEL_COLOR[l];
        return (
          <button
            key={l}
            type="button"
            className="chip"
            aria-pressed={full ? 'true' : n ? 'mixed' : 'false'}
            title={full ? `Alle ${l}-Gruppen abwählen` : `Alle ${l}-Gruppen wählen`}
            onClick={() => onChange(withIds(selected, ids, !full))}
            style={full
              ? { background: color, borderColor: color, color: '#fff' }
              : n ? { borderColor: color, color } : undefined}
          >
            {l}{n > 0 && !full ? ` · ${n}` : ''}
          </button>
        );
      })}
    </>
  );
}

/* ── Group list: collapsible levels with a checkbox per group ── */
export function GroupList({ groups, selected, onChange }: PickerProps) {
  const byLevel = useMemo(() => groupsByLevel(groups), [groups]);
  const [query, setQuery] = useState('');
  // Start with the levels that are partly selected open; whole levels stay folded
  // (their header already says "30/30"), so a long list never opens all at once.
  const [open, setOpen] = useState<Set<Level>>(() => {
    const present = LEVELS.filter(l => byLevel[l].length);
    const partial = present.filter(l => {
      const n = byLevel[l].filter(g => selected.has(g.id)).length;
      return n > 0 && n < byLevel[l].length;
    });
    if (partial.length) return new Set(partial);
    const any = present.find(l => byLevel[l].some(g => selected.has(g.id)));
    return new Set([any ?? present[0]].filter(Boolean) as Level[]);
  });

  const q = query.trim().toLowerCase();
  const total = groups.length;
  const count = groups.filter(g => selected.has(g.id)).length;

  const toggleOpen = (l: Level) => setOpen(prev => {
    const next = new Set(prev);
    if (next.has(l)) next.delete(l); else next.add(l);
    return next;
  });

  return (
    <div>
      {/* Search + summary */}
      <div style={{ padding: '2px 2px 8px' }}>
        <div className="srchbox" style={{ width: '100%' }}>
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>🔍</span>
          <input
            type="search" placeholder="Gruppe suchen…" value={query}
            onChange={e => setQuery(e.target.value)} style={{ fontSize: 12 }}
            aria-label="Gruppe suchen"
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 7, fontSize: 11, color: 'var(--muted)' }}>
          <span>{count} von {total} Gruppen gewählt</span>
          {count > 0 && (
            <button type="button" onClick={() => onChange(new Set())}
              style={{ fontSize: 11, color: 'var(--red)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
              Leeren
            </button>
          )}
        </div>
      </div>

      {LEVELS.filter(l => byLevel[l].length).map(l => {
        const all = byLevel[l];
        const ids = all.map(g => g.id);
        const n = ids.filter(id => selected.has(id)).length;
        const full = n === ids.length;
        const rows = q ? all.filter(g => groupLabel(g.title).toLowerCase().includes(q)) : all;
        if (q && rows.length === 0) return null;
        const isOpen = q ? true : open.has(l);
        const color = LEVEL_COLOR[l];

        return (
          <div key={l} style={{ borderTop: '1px solid var(--border)', padding: '4px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 4px' }}>
              <button
                type="button" onClick={() => toggleOpen(l)} aria-expanded={isOpen}
                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit', color: 'var(--ink)', textAlign: 'left' }}
              >
                <span style={{ fontSize: 9, width: 10, color: 'var(--muted)', display: 'inline-block', transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>▶</span>
                <span className={`lvl lvl-${l.toLowerCase()}`}>{l}</span>
                <span style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{n}/{ids.length} Gruppen</span>
              </button>
              <button
                type="button" onClick={() => onChange(withIds(selected, ids, !full))}
                style={{ flexShrink: 0, fontSize: 11, fontWeight: 600, color, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: '2px 4px' }}
              >
                {full ? 'Keine' : 'Alle'}
              </button>
            </div>

            {isOpen && rows.map(g => {
              const on = selected.has(g.id);
              const label = groupLabel(g.title);
              return (
                <label
                  key={g.id} title={label}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 6px 6px 8px', borderRadius: 7, cursor: 'pointer', background: on ? 'var(--blue-bg)' : 'transparent', marginBottom: 1 }}
                >
                  <input
                    type="checkbox" checked={on}
                    onChange={() => onChange(withIds(selected, [g.id], !on))}
                    style={{ width: 15, height: 15, flexShrink: 0, accentColor: color, cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: 14, flexShrink: 0 }}>{g.emoji}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: on ? 600 : 500, color: on ? 'var(--ink)' : 'var(--ink2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {label}
                  </span>
                  <span style={{ fontSize: 10.5, color: 'var(--muted)', flexShrink: 0 }}>{g.entries.length}</span>
                </label>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
