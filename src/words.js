import { es } from './words/es.js'
import { pt } from './words/pt.js'

// Every word the player reads goes through here. The English sentence is its
// own key: t('Round {n}', { n: 3 }). What has no translation stays English.
export const languages = { en: 'English', es: 'Español', pt: 'Português' }
const books = { es, pt }
const store = 'ashline.language'

function first() {
  try {
    const kept = localStorage.getItem(store)
    if (languages[kept]) return kept
  } catch {}
  // On the first day, what the telephone speaks. Without a page, English.
  const own = ((globalThis.document && globalThis.navigator?.language) || 'en').slice(0, 2).toLowerCase()
  return languages[own] ? own : 'en'
}
export let language = first()
const heard = new Set()
export const onLanguage = (f) => {
  heard.add(f)
  return () => heard.delete(f)
}
export function speak(id) {
  if (!languages[id] || id === language) return
  language = id
  try {
    localStorage.setItem(store, id)
  } catch {}
  if (globalThis.document) document.documentElement.lang = id
  for (const f of heard) f(id)
}
if (globalThis.document) document.documentElement.lang = language

// Marks a key that is kept in data and passed to t() where it is shown.
export const later = (text) => text
export const t = (text, values) => {
  let out = (language !== 'en' && books[language]?.[text]) || text
  if (values) for (const [k, v] of Object.entries(values)) out = out.replaceAll('{' + k + '}', v)
  return out
}
