import { catalog } from '../lib/site/catalog'
import { FAVORITES_KEY, MAX_FAVORITES, toggleFavorite, useSavedIds } from '../lib/site/saved'
import { StarIcon } from './Icons'

const KNOWN: ReadonlySet<string> = new Set(catalog.map((t) => t.id))

export default function FavoriteButton({ id, name }: { id: string; name?: string }) {
  const favs = useSavedIds(FAVORITES_KEY, KNOWN, MAX_FAVORITES)
  const on = favs.includes(id)
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={name ? `Favourite: ${name}` : 'Favourite this tool'}
      title={on ? 'Remove from favourites' : 'Add to favourites'}
      onClick={() => toggleFavorite(id, KNOWN)}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-slate-700 hover:bg-slate-100"
    >
      <StarIcon filled={on} />
    </button>
  )
}
