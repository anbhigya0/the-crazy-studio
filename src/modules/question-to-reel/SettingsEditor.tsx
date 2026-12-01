import type { ClipSettings, InterpretedSettings } from '../../settings/clipSettings'

interface Props {
  value: InterpretedSettings
  onChange(next: InterpretedSettings): void
}

const TOGGLES: { field: keyof ClipSettings; label: string }[] = [
  { field: 'splitEachQuestion', label: 'One clip per question' },
  { field: 'includeFullSolution', label: 'Keep the complete solution' },
  { field: 'removeIntro', label: 'Remove the introduction' },
  { field: 'removeOutro', label: 'Remove the ending (goodbye / subscribe)' },
  { field: 'removeLongPauses', label: 'Remove long pauses' },
  { field: 'keepTeacherVisible', label: 'Keep the teacher visible' },
  { field: 'subtitles', label: 'Add subtitles' }
]

/** Every setting is editable; the words from the voice note that set it are shown underneath. */
export default function SettingsEditor({ value, onChange }: Props) {
  const s = value.settings
  const set = <K extends keyof ClipSettings>(field: K, v: ClipSettings[K]) =>
    onChange({ ...value, settings: { ...s, [field]: v }, reasons: value.reasons.filter((r) => r.field !== field), source: value.source === 'manual' ? 'manual' : value.source })
  const why = (field: keyof ClipSettings) => value.reasons.find((r) => r.field === field)?.evidence

  return (
    <div className="settings">
      <ul className="toggles">
        {TOGGLES.map(({ field, label }) => (
          <li key={field}>
            <label>
              <input type="checkbox" checked={s[field] as boolean} onChange={(e) => set(field, e.target.checked as never)} />
              <span>{label}</span>
            </label>
            {why(field) && <span className="why">from: “{why(field)}”</span>}
            {field === 'removeLongPauses' && s.removeLongPauses && (
              <span className="inline-field">
                longer than{' '}
                <input
                  type="number"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={s.pauseThresholdSec}
                  onChange={(e) => set('pauseThresholdSec', Math.min(10, Math.max(0.5, Number(e.target.value) || 2)))}
                />{' '}
                s
              </span>
            )}
          </li>
        ))}
      </ul>

      <div className="form-row">
        <label>
          <span>Longest clip</span>
          <select value={s.maxClipSec ?? ''} onChange={(e) => set('maxClipSec', e.target.value ? Number(e.target.value) : null)}>
            <option value="">No limit</option>
            {[30, 45, 60, 90, 120, 180, 300].map((n) => (
              <option key={n} value={n}>
                {n < 60 ? `${n} seconds` : `${n / 60} minute${n === 60 ? '' : 's'}`}
              </option>
            ))}
            {s.maxClipSec !== null && ![30, 45, 60, 90, 120, 180, 300].includes(s.maxClipSec) && <option value={s.maxClipSec}>{s.maxClipSec} seconds</option>}
          </select>
          {why('maxClipSec') && <span className="why">from: “{why('maxClipSec')}”</span>}
        </label>
        <label>
          <span>Shape</span>
          <select value={s.aspectRatio} onChange={(e) => set('aspectRatio', e.target.value as ClipSettings['aspectRatio'])}>
            <option value="9:16">Vertical 9:16 (Reels, Shorts)</option>
            <option value="1:1">Square 1:1</option>
            <option value="16:9">Horizontal 16:9</option>
          </select>
          {why('aspectRatio') && <span className="why">from: “{why('aspectRatio')}”</span>}
        </label>
        <label>
          <span>Quality</span>
          <select value={s.quality} onChange={(e) => set('quality', e.target.value as ClipSettings['quality'])}>
            <option value="draft">Draft (fast)</option>
            <option value="standard">Standard</option>
            <option value="high">High</option>
          </select>
          {why('quality') && <span className="why">from: “{why('quality')}”</span>}
        </label>
      </div>

      <label className="block-field">
        <span>Only these questions (blank = all)</span>
        <input
          type="text"
          inputMode="numeric"
          placeholder="e.g. 2, 5, 7"
          value={s.onlyQuestions?.join(', ') ?? ''}
          onChange={(e) => {
            const nums = [...e.target.value.matchAll(/\d+/g)].map((m) => Number(m[0])).filter((n) => n >= 1 && n <= 200)
            set('onlyQuestions', nums.length ? [...new Set(nums)] : null)
          }}
        />
        {why('onlyQuestions') && <span className="why">from: “{why('onlyQuestions')}”</span>}
      </label>

      {s.otherInstructions.length > 0 && (
        <div className="notes">
          <strong>Not handled automatically:</strong>
          <ul>
            {s.otherInstructions.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
