'use client';

/* Background sounds for the vocabulary player: pick one of the soundscapes or
   none, and set its volume apart from the voices (lib/soundscapePlayer.ts). */

import { usePanel } from './usePanel';
import { SOUNDSCAPES, SOUNDSCAPE_GROUPS } from '@/lib/soundscapes';
import { useSoundscape, pickSoundscape, soundscapeOff, setSoundscapeVolume } from '@/lib/soundscapePlayer';

const PANEL_W = 340;

export function SoundscapeControl() {
  const { id, volume, status } = useSoundscape();
  const { open, setOpen, pos, boxRef } = usePanel(PANEL_W);
  const chosen = SOUNDSCAPES.find(s => s.id === id);
  const sounding = status === 'playing' || status === 'loading';

  return (
    <div ref={boxRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        title="Background sounds while you learn"
        style={{
          background: open ? 'var(--blue)' : sounding ? 'var(--blue-bg)' : 'var(--bg)',
          color: open ? '#fff' : sounding ? 'var(--blue)' : 'var(--ink2)',
          border: `1px solid ${open ? 'var(--blue)' : sounding ? 'var(--blue-bd)' : 'var(--border)'}`,
          padding: '5px 11px', borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: 'pointer',
          fontFamily: 'inherit', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 5,
        }}
      >
        {chosen && sounding ? `${chosen.emoji} ${chosen.name}` : '🎧 Sounds'}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Background sounds"
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: pos.x, zIndex: 60,
            width: pos.w, maxHeight: pos.maxH, display: 'flex', flexDirection: 'column',
            background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12,
            boxShadow: '0 12px 32px rgba(15,23,42,0.16)', overflow: 'hidden',
          }}
        >
          {/* Volume and Off stay in view while the list scrolls */}
          <div style={{ padding: '12px 14px 10px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>Background sounds</span>
              <button
                type="button"
                className="sound-chip"
                aria-pressed={!id}
                onClick={soundscapeOff}
                style={{ padding: '5px 14px' }}
              >Off</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <label htmlFor="soundscape-volume" style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink2)' }}>Volume</label>
              <input
                id="soundscape-volume"
                type="range" min={0} max={100} step={1} value={volume}
                onChange={e => setSoundscapeVolume(Number(e.target.value))}
                aria-valuetext={`${volume} percent`}
                style={{ flex: 1, minWidth: 0, height: 28, accentColor: 'var(--blue)', cursor: 'pointer' }}
              />
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--blue)', minWidth: 36, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{volume}%</span>
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>Only the background. The voices keep their own volume.</div>
          </div>

          <div style={{ overflowY: 'auto', overscrollBehavior: 'contain', padding: '4px 14px 12px' }}>
            {SOUNDSCAPE_GROUPS.map(group => (
              <div key={group} role="group" aria-label={group}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--muted)', letterSpacing: '.04em', margin: '10px 0 6px' }}>{group}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {SOUNDSCAPES.filter(s => s.group === group).map(s => (
                    <button
                      key={s.id}
                      type="button"
                      className="sound-chip"
                      aria-pressed={s.id === id}
                      aria-busy={s.id === id && status === 'loading'}
                      onClick={() => pickSoundscape(s)}
                    >
                      <span aria-hidden>{s.emoji}</span>
                      <span>{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div aria-live="polite" style={{ padding: '8px 14px 10px', borderTop: '1px solid var(--border)', fontSize: 11, lineHeight: 1.45, minHeight: 51, color: status === 'failed' ? 'var(--red)' : 'var(--muted)' }}>
            {!chosen ? 'Pick a sound. It loops until you choose Off.'
              : status === 'failed' ? 'This sound could not be loaded. Tap it to try again.'
              : status === 'loading' ? `Loading ${chosen.name}…`
              : status === 'ready' ? `${chosen.name} starts when you read aloud. Tap it to hear it now.`
              : chosen.source.url ? <>
                  <a href={chosen.source.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--blue)' }}>{chosen.source.title}</a>
                  {` by ${chosen.source.by}, ${chosen.source.licence}`}
                </>
              : `${chosen.name}, ${chosen.source.licence}`}
          </div>
        </div>
      )}
    </div>
  );
}
