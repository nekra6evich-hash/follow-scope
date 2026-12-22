// Compare independent map fields. A building at an address cannot prove
// which shop occupies a unit. Never use a requested name as evidence.
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/ł/g,'l')
  .replace(/\bwarsaw\b/g,'warszawa').replace(/отель|готель/gu,'hotel')
  .replace(/[^\p{L}\d/]+/gu,' ').trim()
const street=s=>norm(s).replace(/^(ulica|ul|al|aleja|plac|pl) /,'')
const compact=s=>norm(s).replace(/\s/g,'')
const addressHasStreet=(address,road)=>Boolean(street(road)&&
  (' '+norm(address)+' ').includes(' '+street(road)+' '))
// A spelling hint is never sufficient on its own to identify a venue.
export function similarStreet(a,b){
  a=compact(street(a));b=compact(street(b))
  if(a===b||Math.min(a.length,b.length)<6||Math.max(a.length,b.length)>80||Math.abs(a.length-b.length)>2)return false
  let prev=Array.from({length:b.length+1},(_,i)=>i),before
  for(let i=1;i<=a.length;i++){
    const row=[i]
    for(let j=1;j<=b.length;j++){
      let d=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+Number(a[i-1]!==b[j-1]))
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d=Math.min(d,before[j-2]+1)
      row.push(d)
    }
    before=prev;prev=row
  }
  return prev[b.length]<=2
}
const isLake=f=>f.properties.osm_value==='lake'
export const naturalType=title=>/^(?:jezioro|lake|озеро|морское око|morskie oko|czarny staw|staw)(?=\s|$)/iu.test(title)?'lake':
  /^(?:las|puszcza|forest|лес|ліс)(?=\s|$)|(?:^|\s)(?:пуща|пушча)(?=\s|$)/iu.test(title)?'forest':
  /(?:^|\s)(?:park narodowy|national park|национальный парк|національний парк|нацыянальны парк|park krajobrazowy)(?=\s|$)/iu.test(title)?'park':null
export function naturalDescriptionMatches(title,description){
  const type=naturalType(title)
  if(!type)return true
  const patterns={
    lake:/\b(?:lake|pond|jezioro|staw|zbiornik)\b|озеро|озера|озері|возера|водоем|водойма/iu,
    forest:/\b(?:forest|woodland|las|puszcza)\b|лес|ліс|пушча|пуща/iu,
    park:/\b(?:national park|nature reserve|park narodowy|park krajobrazowy|rezerwat)\b|национальный парк|національний парк|заповедник|заповідник/iu
  }
  return patterns[type].test(description||'')
}
export function preferExactNatural(title,names,hits){
  if(!naturalType(title))return hits
  const exact=hits.filter(hit=>names.some(name=>norm(name)===norm(hit.name)))
  return exact.length?exact:hits
}
const naturalName=s=>{
  const name=norm(s).replace(/^(?:jezioro|lake|озеро|возера|las|puszcza|forest|лес|ліс|park narodowy|national park|национальный парк|національний парк) /u,'')
  return name==='eye of the sea'?'morskie oko':name
}
const countryName=s=>({polska:'pl',poland:'pl','польша':'pl','польща':'pl',belarus:'by','беларусь':'by'})[norm(s)]
const building=p=>p.osm_key==='building'||(!p.name&&p.type==='house')
export const validCoordinates=(lat,lng)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180
export function dedupePlaces(places){
  const address=s=>norm(s).replace(/^(?:ulica|ul|aleja|al|plac|pl) /,'')
  const rank=p=>({documented:6,'named-address':5,corrected:4,overture:3,name:2}[p.evidence]||0)
  const same=(a,b)=>{
    if(!rank(a)||!rank(b)||!norm(a.name)||norm(a.name)!==norm(b.name))return false
    if(a.city&&b.city&&norm(a.city)!==norm(b.city))return false
    if(!validCoordinates(a.lat,a.lng)||!validCoordinates(b.lat,b.lng))return false
    if(Math.hypot((a.lat-b.lat)*111320,(a.lng-b.lng)*111320*Math.cos(a.lat*Math.PI/180))>75)return false
    const x=address(a.address),y=address(b.address)
    if(x&&y&&x!==y)return false
    const sharedId=a.sourceId&&a.sourceId===b.sourceId&&!String(a.sourceId).includes('undefined')
    return Boolean(sharedId||(x&&x===y&&/\p{L}/u.test(x)&&/\d/.test(x)))
  }
  const result=[]
  for(const place of places){
    const i=result.findIndex(other=>same(place,other))
    if(i<0)result.push(place)
    else if(rank(place)>rank(result[i]))result[i]=place
  }
  return result
}
export function safeSourceUrl(value){
  try{
    const url=new URL(value),host=url.hostname.toLowerCase()
    if(url.protocol!=='https:'||url.username||url.password||url.port||
      !host.includes('.')||host.includes(':')||/^[\d.]+$/.test(host)||
      /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid)$/.test(host))return ''
    return url.href
  }
  catch{return ''}
}
export function routeDestination(place){
  if(['listing','building','named-building','unit-conflict','corrected-building'].includes(place.evidence)&&place.name&&place.address)
    return [place.name,place.address].join(', ')
  return `${place.lat},${place.lng}`
}
export function canAutoSave(candidate,signals){
  if(!candidate||candidate.requiresChoice||!validCoordinates(candidate.lat,candidate.lng))return false
  if(candidate.evidence==='wikidata')
    return Boolean(candidate.unique&&signals.city&&!signals.printedAddress?.house
      &&compact(candidate.matchedTitle)===compact(signals.printedTitle))
  if(candidate.evidence==='building'&&!signals.printedTitle&&signals.printedAddress?.house)
    return candidate.name===signals.printedAddress.fullAddress
  if(candidate.evidence==='documented')return Boolean((signals.printedAddress?.house||
    candidate.verifiedAddress&&candidate.address&&candidate.matchedTitle&&
      (!signals.city||norm(signals.city)===norm(candidate.city))||
    candidate.verifiedPlace&&signals.city&&norm(signals.city)===norm(candidate.city))&&
    compact(signals.printedTitle)===compact(candidate.matchedTitle||candidate.name)&&compact(candidate.name))
  if(candidate.evidence==='corrected')return candidate.verifiedCorrection===true
  if(candidate.evidence==='name'&&/^(?:[NWR]\d+|wikipedia:\d+)$/.test(candidate.sourceId||'')){
    const title=norm(signals.printedTitle),actual=norm(candidate.name)
    const aliases=(signals.rule?.kind==='landmark'?signals.rule.names||[]:[]).map(norm)
    const castle=title.startsWith('zamek ')&&title.replace(/^zamek ksiazecy /,'zamek ')===actual
    const coded=Boolean(signals.locationCode&&candidate.coordinateCode===signals.locationCode&&aliases.includes(actual))
    const sameCity=Boolean(signals.city&&norm(signals.city)===norm(candidate.city))
    if(coded||sameCity&&(castle||aliases.includes(actual)))return true
  }
  if(candidate.evidence==='named-address'||candidate.evidence==='overture'){
    const names=[signals.printedTitle,signals.business?.name,...(signals.rule?.names||[])].filter(Boolean)
    if(!names.some(n=>compact(n)===compact(candidate.name)))return false
    const a=signals.printedAddress,city=a?.city||signals.city
    if(city&&norm(candidate.city)!==norm(city))return false
    if(!candidate.address)return false
    if(a?.house){
      const words=norm(candidate.address).split(' ')
      if(!words.includes(norm(a.house))||!addressHasStreet(candidate.address,a.street))return false
    }else if(!city||signals.business?.type==='brand')return false
    return true
  }
  if(signals.business?.type==='brand')return false
  if(candidate.evidence!=='name'||signals.printedAddress?.house)return false
  const expected=norm(signals.printedTitle),actual=norm(candidate.name)
  return Boolean(expected&&expected===actual&&(!signals.city||norm(signals.city)===norm(candidate.city)))
}
const point=f=>f.geometry?.type==='Point'&&Array.isArray(f.geometry.coordinates)&&f.geometry.coordinates.length===2&&
  validCoordinates(f.geometry.coordinates[1],f.geometry.coordinates[0])
const near=(a,b)=>{
  const [x,y]=a.geometry.coordinates,[lon,lat]=b.geometry.coordinates
  return Math.hypot((x-lon)*Math.cos(y*Math.PI/180),y-lat)<.018
}
function nameMatches(s,p){
  const name=norm(p.name),target=norm(s.business?.name||s.names[0])
  if(!name||!target)return false
  if(compact(target)===compact(name))return true
  if(s.business?.type==='brand')return false
  const city=norm(s.city)
  const keys=target.split(' ').filter(k=>k.length>1&&k!==city&&!/^(hotel|villa|willa|pensjonat|projekt|palac|restaurant|restauracja)$/.test(k))
  const words=norm(name+' '+(p.city||'')).split(' ')
  if(!keys.length)return false
  if(s.rule?.kind==='group'){
    const riese=s.rule.names?.[0]==='Projekt Riese Góry Sowie'
    const terms=riese?['riese','osowka','wlodarz','rzeczka']:keys.filter(k=>k.length>=5)
    return terms.some(k=>name.split(' ').includes(k))&&/^(museum|attraction|historic|ruins)$/.test(p.osm_value)
  }
  if(/^(villa|willa|hotel) /.test(target)&&!/(hotel|hostel|guest_house|apartment|chalet|resort|motel)/.test(p.osm_value))return false
  if(s.business?.type==='service'&&keys.length>=2&&city&&norm(p.city)===city&&name===target.split(' ').slice(0,2).join(' '))return true
  const n=keys.filter(k=>words.includes(k)).length
  if(n===keys.length&&keys.some(k=>name.split(' ').includes(k)))return true
  return keys.length>=3&&n>=2&&n/keys.length>=.66&&city&&city===norm(p.city)&&/attraction|castle|museum/.test(p.osm_value)
}

export function matchPlaces(s,features){
  const a=s.printedAddress,city=norm(a?.city||s.city)
  const title=s.names[0]||''
  const matches=[]
  const anchors=features.filter(f=>point(f)&&city&&norm(f.properties.city)===city&&norm(f.properties.name).includes(norm(title)))
  for(const f of features){
    if(!point(f))continue
    const p=f.properties,[lng,lat]=f.geometry.coordinates
    const country=countryName(city)
    const inCity=!city||(country?String(p.countrycode||'').toLowerCase()===country:norm(p.city)===city)
    const natural=naturalType(s.printedTitle||title)
    const byName=nameMatches(s,p)||Boolean(natural&&p.name&&naturalName(p.name)===naturalName(s.printedTitle||title))
    if(natural){
      const types=[p.osm_value,p.type,p.osm_key]
      const allowed=natural==='lake'?['lake','water']:natural==='forest'?['forest','wood']:['national_park','park','nature_reserve','protected_area']
      if(!types.some(t=>allowed.includes(t)))continue
    }
    let evidence='name',score=800,verifiedCorrection=false
    if(a?.house){
      const road=street(a.street),actual=street(p.street)
      const exactName=[title,...(s.names||[]),...(s.rule?.names||[])].some(n=>compact(n)===compact(p.name))
      const confirmedHouse=Boolean(a.house&&p.housenumber&&compact(a.house).split('/')[0]===compact(p.housenumber).split('/')[0])
      const corrected=road!==actual&&(road.replace(/[ao]jsk(a|iej)$/,'ansk$1')===actual||
        Boolean(city&&inCity&&exactName&&confirmedHouse&&similarStreet(road,actual)))
      if(!inCity||!actual||(!corrected&&road!==actual))continue
      if(a.postcode&&p.postcode&&norm(a.postcode)!==norm(p.postcode))continue
      const [house,unit]=compact(a.house).split('/'),[other,otherUnit]=compact(p.housenumber).split('/')
      if(other&&other!==house||unit&&otherUnit&&unit!==otherUnit)continue
      if(!city&&(!a.postcode||p.postcode!==a.postcode))continue
      const church=/^(кост[её]л|церква|kościół)/iu.test(title)&&p.osm_value==='place_of_worship'
      if(corrected&&!church&&!byName)continue
      if(!other){
        if(!byName||!p.name||building(p))continue
        evidence='street';score=600
      }else if(byName||church){
        evidence=unit&&!otherUnit?'named-building':corrected?'corrected':'named-address';score=unit&&!otherUnit?950:1100
        verifiedCorrection=evidence==='corrected'&&exactName&&inCity&&confirmedHouse
      }else if(building(p)&&(!a.postcode||!p.postcode||p.postcode===a.postcode)){
        evidence='building';score=500
      }else continue
    }else if(s.rule?.kind==='group'){
      if(!byName)continue
      evidence='group'
    }else if(isLake(f)&&a&&!a.house&&anchors.some(g=>near(f,g))){
      evidence=byName?'name':'nearby';score=byName?900:700
    }else{
      if(!byName||/^(bus_stop|platform|ticket|residential|commercial|proposed|road)$/.test(p.osm_value))continue
      if(a&&!a.house&&p.osm_key!=='natural'&&!isLake(f))continue
      if(!inCity&&!isLake(f)&&(!s.business||s.business.type!=='lodging'))continue
      if(s.business?.type==='lodging'&&p.osm_value==='hotel')score+=60
      if(/^(?:villa|willa)\s/i.test(title)&&p.osm_value==='guest_house')score+=70
    }
    const address=[[p.street,p.housenumber].filter(Boolean).join(' '),[p.postcode,p.city||p.village].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    matches.push({name:evidence==='building'?title:p.name,address,city:p.city||'',lat,lng,score,evidence,
      verifiedCorrection,
      country:p.countrycode?.toLowerCase(),type:p.osm_value,sourceId:p.osm_type+p.osm_id})
  }
  const sorted=matches.sort((x,y)=>y.score-x.score)
  const groupSite=m=>s.rule?.names?.[0]==='Projekt Riese Góry Sowie'&&m.evidence==='group'
    ?norm(m.name).match(/\b(osowka|wlodarz|rzeczka)\b/)?.[0]:null
  const relevant=sorted[0]?.evidence==='nearby'&&sorted[0].type==='lake'?sorted.filter(m=>m.evidence==='nearby'):sorted
  return relevant.filter((m,i)=>!(i&&m.evidence==='building')&&relevant.findIndex(x=>
    x.sourceId===m.sourceId||(groupSite(m)&&groupSite(m)===groupSite(x)))===i).slice(0,6)
}
