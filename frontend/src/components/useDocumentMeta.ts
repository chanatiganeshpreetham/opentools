import { useEffect } from 'react'

/** Sets document.title and the meta description for the current route. */
export function useDocumentMeta(title: string, description: string) {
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
}
