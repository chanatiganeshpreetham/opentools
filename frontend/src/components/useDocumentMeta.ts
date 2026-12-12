import { useEffect } from 'react'

/**
 * Sets document.title and the meta description for the current route. With `noindex`, a
 * `<meta name="robots" content="noindex">` is present while the route is shown and removed after.
 */
export function useDocumentMeta(title: string, description: string, noindex = false) {
  useEffect(() => {
    document.title = title
    let el = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (!el) {
      el = document.createElement('meta')
      el.name = 'description'
      document.head.appendChild(el)
    }
    el.content = description
  }, [title, description])
  useEffect(() => {
    if (!noindex) return
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.appendChild(robots)
    return () => robots.remove()
  }, [noindex])
}
