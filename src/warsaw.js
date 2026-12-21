const key = s => String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/ł/g,'l').replace(/^warsaw$/,'warszawa').replace(/^(ulica|ul\.?)\s+/,'').replace(/[^\p{L}\d/]/gu,'')
const titleKey=s=>key(s).replace(/^(отель|готель|hotel)/,'hotel')
const addressKey=s=>{
  const clean=String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ł/g,'l')
    .replace(/\b(?:ulica|ul)\.?\s+/g,'').replace(/\bpl\.?\s+/g,'plac ')
    .replace(/\bal\.?\s+/g,'aleja ').replace(/\s*\/\s*(?:lok\.?\s*)?/g,'/')
    .replace(/[.,]/g,'').trim()
  const first=clean.match(/^(\d+[a-z]?(?:\/\w+)?)\s+(.+)$/)
  return key(first?first[2]+' '+first[1]:clean)
}
export function bucket(name,mask=127){
  let hash=0
  for(const c of key(name))hash=(hash*31+c.codePointAt(0))&mask
  return hash
}

export async function warsawPlaces(s,building,requirePostcode=false){
  const a=s.printedAddress
  if(key(a?.city||s.city)!=='warszawa'||!key(s.printedTitle))return []
  const lookup=s.printedTitle.replace(/^(отель|готель)\s*/iu,'Hotel ')
  const {default:rows}=await import(`./warsaw/${bucket(lookup)}.js`)
  const hits=[]
  for(const [name,street,post,lat,lng,weak] of rows){
    if(titleKey(name)!==titleKey(s.printedTitle))continue
    if(requirePostcode&&(!a?.postcode||post!==a.postcode))continue
    let address=[street,post,'Warszawa'].filter(Boolean).join(', ')
    let evidence='overture',verifiedCorrection=false
    const near=['building','listing'].includes(building?.evidence)&&Math.hypot((lat-building.lat)*111000,(lng-building.lng)*68200)<50
    if(a){
      if(!a.house||!a.street||a.postcode&&post&&post!==a.postcode)continue
      const [house,unit]=a.house.split('/')
      if(building&&!near||weak&&!near)continue
      const surname=a.street.trim().split(/\s+/).at(-1)
      const shortStreet=near&&!unit&&post&&post===a.postcode&&key(surname).length>=5&&
        addressKey(street)===addressKey(surname+' '+house)
      const printed=street.match(/^(.*?)\s+(\d+[A-Za-z]?(?:\/\w+)?)$/u)
      const corrected=Boolean(printed&&[a.house,house].includes(printed[2])&&similarStreet(a.street,printed[1]))
      if(!shortStreet&&!corrected&&addressKey(street)!==addressKey(a.street+' '+a.house)&&addressKey(street)!==addressKey(a.street+' '+house)){
        if(!near||!unit||!post||post!==a.postcode||addressKey(street)!==addressKey(a.street+' '+unit))continue
        // The listing confirms the full address; the map's named point is nearby,
        // although its house number appears to be the unit number.
        if(building.evidence==='listing'){
          hits.push({name,address:a.fullAddress,city:'Warszawa',lat,lng,country:'pl',
            evidence:'unit-conflict',credit:'Overture Maps · справочник'})
        }else hits.push({...building,name,address:a.fullAddress,evidence:'unit-conflict'})
        continue
      }
      if(unit&&(addressKey(street)===addressKey(a.street+' '+house)||corrected&&printed[2]===house))evidence='named-building'
      else if(corrected){evidence='corrected';verifiedCorrection=true}
      address=corrected?[street,post,'Warszawa'].filter(Boolean).join(', '):a.fullAddress
    }else if(building?!near:weak)continue
    hits.push({name,address,city:'Warszawa',lat,lng,country:'pl',evidence,verifiedCorrection,credit:'Overture Maps'})
  }
  return hits.slice(0,6)
}
import {similarStreet} from './placeMatch.js'

