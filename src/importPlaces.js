import {checkStoredImage} from './imageLimits.js'
import {safeSourceUrl} from './placeMatch.js'

// Imported files are untrusted. Keep only the fields used by the app.
export function parsePlacesImport(text) {
  const data = JSON.parse(text)
  const rows = Array.isArray(data) ? data : data?.places
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000) throw Error('Некорректный список мест')
  const ids = new Set()
  return rows.map(p => {
    if (!p || typeof p !== 'object' || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 ||
        !Number.isFinite(p.lng) || Math.abs(p.lng) > 180 ||
        typeof p.name !== 'string' || !p.name.trim() || p.name.length > 300 ||
        !((typeof p.id === 'number' && Number.isFinite(p.id)) ||
          (typeof p.id === 'string' && /^[\w-]{1,100}$/.test(p.id))) || ids.has(String(p.id)))
      throw Error('Некорректная запись места')
    ids.add(String(p.id))
    const string = (key, max = 1000) => {
      if (p[key] == null) return ''
      if (typeof p[key] !== 'string' || p[key].length > max) throw Error('Некорректное поле места')
      return p[key]
    }
    const screenshot = string('screenshot', 2_000_000)
    if (screenshot && !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(screenshot))
      throw Error('Недопустимый формат изображения')
    checkStoredImage(screenshot)
    let source = string('source', 2048)
    if (source) {
      source = safeSourceUrl(source)
      if (!source) throw Error('Недопустимая ссылка')
    }
    return {id:p.id, name:p.name.trim(), lat:p.lat, lng:p.lng, address:string('address'),
      city:string('city'), note:string('note', 10000), status:p.status === 'visited' ? 'visited' : 'want',
      isFood:p.isFood === true || p.category === 'food', screenshot, source,
      screenshotHash:/^[a-f0-9]{64}$/.test(p.screenshotHash || '') ? p.screenshotHash : '',
      credit:string('credit'), coordinateCode:string('coordinateCode', 100), evidence:string('evidence', 100)}
  })
}

// Old browser storage is also untrusted. Never render remote image URLs.
export function validateStoredPlaces(rows) {
  if (!Array.isArray(rows)) throw Error('Некорректное хранилище')
  if (!rows.length) return []
  const cleaned = rows.map(p => {
    if (!p || typeof p !== 'object') throw Error('Некорректная запись места')
    const screenshot = typeof p.screenshot === 'string' &&
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(p.screenshot) &&
      p.screenshot.length <= 2_000_000 ? p.screenshot : ''
    const source = safeSourceUrl(p.source)
    return {...p, screenshot, source}
  })
  return parsePlacesImport(JSON.stringify(cleaned))
}
