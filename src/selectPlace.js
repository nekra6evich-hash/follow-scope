import {extractSignals,normalizeCity} from './placeSearch.js'
import {similarStreet} from './placeMatch.js'
import {listingFor} from './addressRegistry.js'

const ui=/подпис|отзыв|информац|открыт|закрыт|маршрут|сохранить|поделиться|в путь|реклам|поблизости|самовывоз|доставк|публикаци|подписчик|откроет|телефон|booking|followers|sponsored|obserwuj|opinie|wyznacz trasę|отправить|годин|відгуки|підпис|перевод|https?:|www\.|\.com\/|[@_]|(?:\d+[\s,.]*)+(?:zł|pln|минут|грн|зл)|\d[:.]\d\d\b|\d[.,]\d\s*[★(ж]|[★★★★★]/iu
const titleType=/^(?:hotel|villa|willa|pałac|marina|kajaki|alpaki|farma|skit|projekt|zamek|muzeum|museum|park|restauracja|kawiarnia|restaurant|cafe|café|bistro|bar|отель|готель|кост[её]л|замок|музей|церква|kościół|кафе|ресторан)\s+\p{L}/iu
const prefix=/^(?:ul(?:ica)?|al(?:eja)?|plac|pl|rondo|osiedle|street|avenue|boulevard|blvd|rue|via|calle|straße|strasse|вул(?:иця|іца)?|улица|ул)\.?\s+/iu
const clean=s=>s.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu,'').replace(/^\p{L}[,.)]?\s+(?=\p{Lu}\p{Ll})/u,'').replace(/\s+[a-vxyz]$/u,'').trim()
const cityName=s=>normalizeCity(s)||s
function address(text,next){
  const line=clean(text).replace(/\b(\d\d)[. ](\d{3})\b/g,'$1-$2')
  if(ui.test(line)||line.length>95)return
  const postcode=line.match(/\b(?:\d\d-\d{3}|\d{6}|\d{5})\b/)?.[0]||''
  const body=line.replace(postcode,'').replace(/,?\s*\b(?:poland|polska)\b/ig,'').trim()
  const match=body.match(/^([\p{L}.'’ -]+?)\s+(\d{1,4}[A-Za-z]?(?:\s*\/\s*[\da-zA-Z]+)?)\s*(?:,?\s+|,\s*)?(\p{Lu}[\p{L} -]+)?$/u)
  const houseFirst=!match&&(body.match(/^(\d{1,4}[A-Za-z]?)\s+([\p{L}.'’ -]+?),\s*(\p{Lu}[\p{L} -]+)$/u)||
    postcode&&body.match(/^(\d{1,4}[A-Za-z]?)\s+([\p{L}.'’ -]+?),?\s+(\p{Lu}[\p{L} -]+)$/u))
  const area=postcode&&/^(?:dolina|park|rezerwat)\s/iu.test(body)&&body.match(/^([^,]+),\s*(.+)$/)
  if(!match&&!houseFirst&&!area)return
  const street=(houseFirst?.[2]||(match||area)[1]).trim()
  const house=houseFirst?.[1]||match?.[2].replace(/\s/g,'')||''
  if(!postcode&&houseFirst&&!prefix.test(street)&&!/(?:street|road|avenue|boulevard|lane|drive|strasse|straße)$/iu.test(street))return
  const following=postcode&&next&&/^\p{Lu}[\p{L}-]{2,30}$/u.test(clean(next))?clean(next):''
  const city=cityName((houseFirst?.[3]||match?.[3]||area?.[2]||following).trim())
  if(!prefix.test(street)&&!postcode&&!(city&&line.includes(',')))return
  if(!prefix.test(street)&&titleType.test(street)&&!area)return
  const fullAddress=[[street,house].filter(Boolean).join(' '),[postcode,city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return {street,house,postcode,city,fullAddress}
}

export function selectPlace(lines){
  const addresses=[],titles=[]
  let plus=''
  for(const [i,l] of lines.entries()){
    const next=lines[i+1]
    const close=next && next.mid>l.mid && next.mid-l.mid<3.6*l.avg && Math.abs(next.l-l.l)<5*l.avg
    const join=close&&(prefix.test(clean(l.text))||/\d{1,4}[A-Za-z]?(?:\/\w+)?[,\s]*$/u.test(l.text)||
      /^\d{1,4}[A-Za-z]?\s+/u.test(l.text)&&/^\d{5}\b/u.test(next.text))
    const code=[l.alt,l.text].filter(Boolean).map(text=>text.match(/(?:^|[^\p{L}\d])([23456789CFGHJMPQRVWX]{4,8})\s*\+\s*([23456789CFGHJMPQRVWX]{2,3})(?![\p{L}\d])/iu)?.slice(1)).find(Boolean)
    if(code){plus=code[0].toUpperCase()+'+'+code[1].toUpperCase();continue}
    const a=address(l.text,close&&next.text)||join&&address(`${l.text} ${next.text}`)
    const alt=l.alt&&(address(l.alt,close&&next.text)||join&&address(`${l.alt} ${next.text}`))
    if(a||alt){
      const betterStreet=alt&&a&&alt.house===a.house&&alt.city===a.city&&alt.postcode===a.postcode&&similarStreet(a.street,alt.street)&&
        (l.altConfidence||0)>(l.confidence||0)+8
      const value=alt&&(!a||betterStreet||(/\/[A-Za-z]/.test(a.house)&&a.street===alt.street&&a.postcode===alt.postcode))?alt:a
      addresses.push({value,mid:l.mid})
      continue
    }
    if(ui.test(l.text)||/^музей истории(?:\s*[:–—-]|$)/i.test(l.text))continue
    let title=clean(l.text.split(/\s+[+•*|]\s+/)[0]).replace(/[«»“”"]/g,'').trim()
    if(!title||! /^\p{Lu}/u.test(title)||title.length<3||title.length>72||/[\d]{3}|[,():=]|\.{2}|^\d| \d+$/.test(title))continue
    if(l.large && l.ink===1 || titleType.test(title)){
      let prev=l
      for(const n of lines.slice(i+1,i+3)){
        if(!n.large||!prev.large||prev.ink!==n.ink||n.mid-prev.mid>3*prev.avg||Math.abs(n.l-prev.l)>prev.avg*1.6||Math.abs(n.avg-prev.avg)>.28*prev.avg||ui.test(n.text))break
        const cont=clean(n.text)
        if(!/^\p{Lu}[\p{L} .'-]*$/u.test(cont)||cont.length<2)break
        title+=' '+cont;prev=n
      }
    }
    const type=titleType.test(title)
    const score=(type?45:0)+(l.large?40:0)+(l.confidence||0)/6+(/\p{Ll}\p{Lu}/u.test(title)?20:0)
      +Math.min(14,title.split(/\s+/).length*4)-(title.split(' ').length>6?28:0)
    if(type||l.large||score>=30)titles.push({title,score,mid:l.mid})
  }
  const bestRow=titles.sort((a,b)=>b.score-a.score)[0],best=bestRow?.title||''
  const a=addresses.sort((a,b)=>Number(!!b.value.postcode)-Number(!!a.value.postcode)||
    Math.abs(a.mid-(bestRow?.mid||0))-Math.abs(b.mid-(bestRow?.mid||0)))[0]?.value
  if(!best&&!a){
    const sig=extractSignals(lines.map(l=>l.text).join('\n'))
    if(!sig.rule?.names?.length)return null
    return {...sig,names:[sig.rule.names[0]],printedTitle:sig.rule.names[0],
      printedAddress:null,addresses:[],city:sig.rule.city||sig.city||''}
  }
  const sig=extractSignals(best)
  const name=sig.rule?.names[0]||best
  const place=best.split(/\s+[-–—]\s+/)
  const city=a?.city||sig.city||(place.length===2&&!sig.rule?place[1]:'')
  const business=sig.business?{...sig.business,name:place.length===2?place[0]:name,city,street:'',house:'',postcode:'',fullAddress:'',...a,complete:!!a}:null
  const alternate=titles.find(t=>t.title!==best&&titleType.test(t.title)&&t.score>=50)?.title
  // A postcode printed beside a plus code is a location hint, not a street address.
  const locationPostcode=plus?lines.flatMap(l=>[l.text,l.alt].filter(Boolean))
    .map(t=>t.match(/(?:^|[^\d])(\d{2}[-–—. ]\d{3})(?!\d)/u)?.[1]?.replace(/[-–—. ]/,'-')).find(Boolean)||'':''
  const result={...sig,names:[name].filter(Boolean),business,city,addresses:a?[a.fullAddress]:[],locationCode:plus,alternate,
    locationPostcode,printedTitle:best,printedAddress:a||null,raw:[best,a?.fullAddress,plus,locationPostcode].filter(Boolean).join('\n')}
  // Correct a misread street only when a verified venue, city and house agree.
  const listing=a?.house&&listingFor(result)
  if(listing?.point&&similarStreet(a.street,listing.street)){
    const fullAddress=[[listing.street,a.house].join(' '),[a.postcode,a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    return {...result,ocrPrintedAddress:a,addressCorrection:listing.source,
      printedAddress:{...a,street:listing.street,fullAddress},addresses:[fullAddress]}
  }
  return result
}
