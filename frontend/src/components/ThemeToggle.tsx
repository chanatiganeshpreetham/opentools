import { setTheme, useTheme, type ThemeChoice } from '../lib/site/theme'

const OPTIONS: [ThemeChoice, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

export default function ThemeToggle() {
  const theme = useTheme()
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <span>Theme</span>
      <select
        className="min-h-11 rounded-md border border-slate-500 bg-white px-2 py-1.5"
        value={theme}
        onChange={(e) => setTheme(e.target.value as ThemeChoice)}
      >
        {OPTIONS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}
