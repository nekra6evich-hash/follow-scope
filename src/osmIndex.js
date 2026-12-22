import {similarStreet} from './placeMatch.js'

// QLever exposes a public, read-only index of OpenStreetMap.
export function indexNames(signals) {
  const title = (signals.business?.name || signals.printedTitle || '').trim()
  if (!title) return []
  const names = [title]
  if(['brand','food'].includes(signals.business?.type)){
    const spaced=title.replace(/(\p{Ll})(\p{Lu})/gu,'$1 $2')
    if(spaced!==title)names.push(spaced)
    if(/^\p{Lu}{3,}$/u.test(title))names.push(title[0]+title.slice(1).toLowerCase())
  }
  if (signals.rule?.kind === 'landmark') names.push(...(signals.rule.names || []))
  if (signals.business?.type === 'lodging') {
    const core = title.replace(/^(?:villa|willa|hotel|pensjonat)\s+/iu, '')
    if (core !== title && core.split(/\s+/).length >= 2)
      names.push(...['Pensjonat', 'Willa', 'Villa', 'Hotel'].map(prefix => prefix + ' ' + core))
  }
  if (signals.business?.type === 'service' && signals.city &&
      title.toLowerCase().includes(signals.city.toLowerCase())) {
    const words = title.split(/\s+/)
    if (words.length >= 4) names.push(words.slice(0, -2).join(' '))
  }
  return [...new Set(names)].slice(0, 6)
}

export function indexPoint(wkt) {
  if (typeof wkt !== 'string' || wkt.length > 1_000_000 ||
      !/^(?:POINT|POLYGON|MULTIPOLYGON)\s*\(/i.test(wkt)) return null
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,count=0
  for (const [,a,b] of wkt.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)) {
    const x=Number(a),y=Number(b)
    if (++count>50000 || Math.abs(x)>180 || Math.abs(y)>90) return null
    minX=Math.min(minX,x);maxX=Math.max(maxX,x)
    minY=Math.min(minY,y);maxY=Math.max(maxY,y)
  }
  if (!count) return null
  // Polygon centers are approximate map markers, not verified entrances.
  return {lng:(minX+maxX)/2,lat:(minY+maxY)/2}
}

// Both addresses serve the same index. Try the second ingress only when slow.
export async function fetchOsmIndex(query, fetchJson) {
  const suffix='/api/osm-planet?query='+encodeURIComponent(query)
  const primary=fetchJson('https://qlever.cs.uni-freiburg.de'+suffix,2500).catch(()=>null)
  let timer,alternate
  const startAlternate=()=>alternate??=fetchJson('https://qlever.dev'+suffix,1900).catch(()=>null)
  const backup=new Promise(resolve=>{
    timer=setTimeout(()=>resolve(startAlternate()),600)
  })
  const first=await Promise.race([
    primary.then(data=>({data,primary:true})), backup.then(data=>({data,primary:false}))
  ])
  clearTimeout(timer)
  if(first.data)return first.data
  return first.primary?await startAlternate():await primary
}

const CACHE_KEY='followscope-osm-index-v4', CACHE_AGE=24*60*60*1000
// Search terms stay in memory instead of surviving browser restarts.
const memoryCache=new Map()
const sessionCache={getItem:key=>memoryCache.get(key),setItem:(key,value)=>memoryCache.set(key,value)}
function readCache(storage){
  try{return JSON.parse(storage?.getItem(CACHE_KEY)||'[]').filter(entry=>Date.now()-entry.time<CACHE_AGE)}
  catch{return []}
}
function saveCache(storage,entries){
  try{storage?.setItem(CACHE_KEY,JSON.stringify(entries.slice(0,50)))}catch{}
}

export async function searchOsmIndex(signals, fetchJson, storage) {
  const names = indexNames(signals)
  if (!names.length) return []
  if(storage===undefined)storage=sessionCache
  const cacheKey=JSON.stringify([names,signals.city||'',signals.printedAddress?.fullAddress||'',
    signals.business?.type||'',signals.rule?.kind||''])
  const cache=readCache(storage), cached=cache.find(entry=>entry.key===cacheKey)
  if(cached?.hits?.length&&cached.hits.every(hit=>
    typeof hit.name==='string'&&Number.isFinite(hit.lat)&&Math.abs(hit.lat)<=90&&
    Number.isFinite(hit.lng)&&Math.abs(hit.lng)<=180&&
    /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(hit.sourceId||'')&&
    ['name','nearby','named-address','corrected'].includes(hit.evidence)))return cached.hits
  const values = names.map(name => JSON.stringify(name)).join(' ')
  const address = signals.printedAddress
  const houses=address?.house?[...new Set([address.house,address.house.split('/')[0]])]:[]
  const houseFilter=houses.length&&signals.business?.type!=='service'
    ?'FILTER(BOUND(?house) && STR(?house) IN ('+houses.map(v=>JSON.stringify(v)).join(',')+'))':''
  const nameProperties=['official_name','alt_name','name:pl','name:en','name:ru','name:uk']
    .map(p=>'<https://www.openstreetmap.org/wiki/Key:'+p+'>')
  const nameMatch=signals.business?.type==='service'
    ?'VALUES ?name { '+values+' } ?element osmkey:name ?name . BIND(?name AS ?matched)'
    :`VALUES ?matched { ${values} }
  ?element (osmkey:name|${nameProperties.join('|')}) ?matched ;
    osmkey:name ?name .`
  const query = `PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
SELECT ?element ?name ?matched ?geometry ?street ?house ?city ?postcode WHERE {
  ${nameMatch}
  ?element geo:hasGeometry/geo:asWKT ?geometry .
  OPTIONAL { ?element <https://www.openstreetmap.org/wiki/Key:addr:street> ?street }
  OPTIONAL { ?element <https://www.openstreetmap.org/wiki/Key:addr:housenumber> ?house }
  OPTIONAL { ?element <https://www.openstreetmap.org/wiki/Key:addr:city> ?city }
  OPTIONAL { ?element <https://www.openstreetmap.org/wiki/Key:addr:postcode> ?postcode }
  ${houseFilter}
} LIMIT 30`
  const data = await fetchOsmIndex(query,fetchJson)
  const key = value => String(value || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').trim()
  const bindings=Array.isArray(data?.results?.bindings)?data.results.bindings.slice(0,100):[]
  const hits = bindings.filter(row=>row&&typeof row==='object').flatMap(row => {
    const name = row.name?.value, id = row.element?.value, point = indexPoint(row.geometry?.value)
    if (!point || !names.includes(row.matched?.value || name) || !/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(id || '')) return []
    const street = row.street?.value, house = row.house?.value, city = row.city?.value, postcode=row.postcode?.value
    if(address?.postcode&&postcode&&key(address.postcode)!==key(postcode))return []
    if (signals.city && city && key(signals.city) !== key(city)) return []
    if (signals.city && !city && !key(name).includes(key(signals.city)) && signals.rule?.kind !== 'landmark') return []
    const sameHouse=Boolean(address&&house&&key(address.house)===key(house))
    const sameCity=Boolean(city&&key(address?.city||signals.city)===key(city))
    const corrected=Boolean(address&&street&&sameHouse&&sameCity&&similarStreet(address.street,street))
    const exactAddress = Boolean(address && street && sameHouse && sameCity &&
      key(address.street) === key(street))
    if (address && street && house && ((!corrected&&key(address.street) !== key(street)) || !sameHouse)) return []
    // A named service without address tags is only an approximate match.
    const expectedCity=key(address?.city || signals.city)
    if (address && !exactAddress && !corrected && !(signals.business?.type === 'service' &&
      expectedCity && key(name).includes(expectedCity))) return []
    const matched=row.matched?.value
    // Keep the published full name when the short OSM label omits the city.
    const display=signals.rule?.kind==='landmark'&&matched&&key(matched).startsWith(key(name)+' ')
      ?matched:name
    return [{name:display, ...point, address: [street, house, city].filter(Boolean).join(' '),
      city: city || '', evidence: corrected ? 'corrected' : exactAddress ? 'named-address' : address ? 'nearby' : 'name',
      verifiedCorrection:corrected,
      sourceId: id, credit: '© OpenStreetMap contributors', type: 'place'}]
  })
  const unique = [...new Map(hits.map(hit => [hit.sourceId, hit])).values()]
  // An inferred city is insufficient to disambiguate equally named landmarks.
  const result=signals.rule?.kind === 'landmark' && unique.length > 1 ? [] : unique
  if(result.length)saveCache(storage,[{key:cacheKey,time:Date.now(),hits:result},...cache.filter(entry=>entry.key!==cacheKey)])
  return result
}
