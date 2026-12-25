import { Moon, Sun } from 'lucide-react'

export type Theme = 'dark' | 'light'

export function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button className="icon-button" type="button" onClick={onToggle} aria-label={`Aktifkan tema ${next === 'dark' ? 'gelap' : 'terang'}`}>
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
