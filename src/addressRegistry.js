import {similarStreet} from './placeMatch.js'

// Public venue listings supply addresses only. Coordinates come from a map
// or the Polish address register. Never infer a shop entrance from a house.
const listings = [
  ['Hotel Pałac Alexandrinum','Poświętne','Krubki-Górki','13a','https://www.palac-alexandrinum.pl/kontakt',
    [52.2978,21.3872],'Fullinfo · Hotel Pałac Alexandrinum','05-326',
    'https://www.fullinfo.pl/en/index.php?latlng=52.2978%2C21.3872',
    ['Hotel Pałac Alexandrinum - Poświętne'],true,true],
  ['Miejskie Muzeum Zabawek w Karpaczu','Karpacz','Kolejowa','3','https://www.muzeumzabawek.pl/kontakt/',
    [50.7823958,15.7617977],'© OpenStreetMap contributors','58-540','https://www.openstreetmap.org/node/10632748891',
    ['Muzeum Zabawek w Karpaczu'],true,true],
  ['Muzeum Emigracji w Gdyni','Gdynia','Polska','1','https://polska1.pl/kontakt/',
    [54.5330528,18.5483911],'© OpenStreetMap contributors','81-339','https://www.openstreetmap.org/node/4166264453',
    ['Emigration Museum Gdynia','Muzeum Emigracji'],true,true],
  ['Morskie Oko','Zakopane','Dolina Rybiego Potoku','','https://www.visitmalopolska.pl/en_GB/obiekt/-/poi/morskie-oko',
    [49.1973771,20.0707166],'© OpenStreetMap contributors','34-500','https://www.openstreetmap.org/way/27952583',
    ['Eye of the Sea'],true,true],
  ['Skit w Odrynkach','Odrynki','','','https://www.openstreetmap.org/way/1158250899',
    [52.9334449,23.6176731],'© OpenStreetMap contributors','','https://www.openstreetmap.org/way/1158250899',
    ['Skit Świętych Antoniego i Teodozjusza Pieczerskich w Odrynkach'],false,true],
  ['Kościół św. Dominika','Warszawa','Dominikańska','2','https://archwwa.pl/parafie/warszawa-sw-dominika-na-sluzewie/',
    [52.1754732,21.0361485],'Parafie.net','02-741','https://parafie.net/parafia-sw-dominika-warszawa/',
    ['Костёл Святого Доминика','Костел Святого Доминика','Костел Святого Домініка']],
  ['Kajaki Piaseczno Jacek Andrzejak','Piaseczno','aleja Brzóz','39',
    'https://mapaprzygod.pl/atrakcje/mazowieckie/piaseczno/kajaki-piaseczno-jacek-andrzejak',[52.0514519,21.0249121],'MapaPrzygód'],
  ['Fit Cake','Warszawa','Powązkowska','40/U4','https://fitcake.pl/miasta/warszawa-zoliborz/',
    [52.257183,20.967222],'Vegan Guide','01-797','https://vegan-guide.eu/pl/fit-cake-warszawa-zoliborz'],
  ['ALDI','Warszawa','Zygmunta Hübnera','1','https://www.aldi.pl/wyszukiwarka-sklepu/wyszukiwarka-sklepu/warszawa/zygmunta-huebnera-1/3585323.html',
    [52.25761304,20.96815041],'ALDI','01-756'],
  ['Marina Diana','Białobrzegi','Wczasowa','24','https://marinadiana.pl/wp-content/uploads/2024/08/REGULAMIN-PLAZY-MARINA-DIANA.pdf',
    [52.4502089,21.0642766],'Near-place','05-127','https://pl.near-place.com/marina-diana-hotel-i-centrum-konferencyjne-pod-warszawa-zalew-zegrzynski-wczasowa-24-bialobrzegi/en',[],true],
  ['LIDL','Warszawa','Ludwika Rydygiera','6','https://www.lidl.pl/static/assets/01_Godziny_otwarcia_sklepow_121225-1929520.pdf',
    null,'Lidl · GUGiK','01-793',null,[],true],
  ['Villa Brzozowy Gaj','Karpacz','Sadowa','2','https://www.booking.com/hotel/pl/brzozowy-gaj-karpacz.html',
    null,'Booking.com · GUGiK','58-540',null,[],true],
  ['RollZa','Warszawa','Cybernetyki','3A/U2','https://wolt.com/en/pol/warsaw/restaurant/rollza-i-pizza-w-rolce'],
  ['Rost Kebab','Warszawa','Powązkowska','40/11','https://cityon.pl/miejsce/rost-kebab-warszawa-powazkowska-40-11',
    [52.25736,20.966805],'CityOn','01-797','https://cityon.pl/miejsce/rost-kebab-warszawa-powazkowska-40-11'],
  ['Alpaki Warszawa Dobre Miejsce','Warszawa','Farbiarska','5','https://alpakiwarszawa.pl/']
]
const key = s => String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/ł/g,'l').replace(/^warsaw$/,'warszawa').replace(/^(ulica|ul\.?)\s+/,'').trim()
const nameKey=s=>key(s).replace(/\s+/g,'')

export function listingFor(s){
  const a=s.printedAddress
  if(!a&&s.business?.type==='brand')return null
  const matches=listings.filter(([name,city,street,house,,,,postcode,,aliases=[]])=>{
    if(![name,...aliases].some(n=>nameKey(n)===nameKey(s.printedTitle))||(a?.city||s.city)&&key(city)!==key(a?.city||s.city))return false
    if(!a&&!s.city&&name.split(/\s+/).length===1)return false
    if(!a&&!s.city&&['food','brand','service'].includes(s.business?.type))return false
    if(postcode&&a?.postcode&&postcode!==a.postcode)return false
    if(!a)return true
    const correctedStreet=a.street?.replace(/[ao]jsk(a|iej)$/i,'ańsk$1')
    return (key(street)===key(a.street)||key(street)===key(correctedStreet)||similarStreet(street,a.street))&&
      [key(house),key(house.split('/')[0])].includes(key(a.house))
  })
  if(matches.length!==1)return null
  const [name,city,street,house,source,point,credit,postcode,pointSource,,verifiedVenue,verifiedPlace]=matches[0]
  return {name,city,street,house,source,point,credit,pointSource,verifiedVenue,verifiedPlace,postcode:a?.postcode||postcode}
}

export async function registryCandidate(s,listing,fetchJson){
  const printed=listing||s.printedAddress
  const a=printed&&{...printed,city:printed.city||s.city}
  if(!a?.city||(!a.street&&!listing?.verifiedPlace)||(!a.house&&!listing?.verifiedPlace)||(!listing&&a.postcode&&!/^\d{2}-\d{3}$/.test(a.postcode)))return null
  if(listing?.point&&Number.isFinite(listing.point[0])&&Math.abs(listing.point[0])<=90&&
      Number.isFinite(listing.point[1])&&Math.abs(listing.point[1])<=180){
    return {name:listing.name,city:listing.city,address:[[listing.street,listing.house].filter(Boolean).join(' '),
      listing.postcode,listing.city].filter(Boolean).join(', '),lat:listing.point[0],lng:listing.point[1],
      country:'pl',evidence:'documented',verifiedAddress:!!listing.verifiedVenue,
      matchedTitle:s.printedTitle,source:listing.pointSource||listing.source,credit:listing.credit,type:'place'}
  }
  const house=a.house.split('/')[0]
  const street=a.street.replace(/^ul\.?\s+/i,'').replace(/[ao]jsk(a|iej)$/i,'ańsk$1')
  const query=a.city+', '+street+' '+house
  const data=await fetchJson('https://services.gugik.gov.pl/uug/?request=GetAddress&address='+encodeURIComponent(query)+'&srid=4326',1600)
  const exact=Object.values(data?.results||{}).filter(p=>
    key(p.city)===key(a.city)&&key(p.street)===key(street)&&key(p.number)===key(house)&&
    (!a.postcode||p.code===a.postcode)&&p.x>14&&p.x<25&&p.y>48&&p.y<56)
  if(exact.length!==1)return null
  const p=exact[0]
  return {name:s.printedTitle,city:p.city,lat:Number(p.y),lng:Number(p.x),country:'pl',
    address:[street+' '+(listing?.house||house),p.code,p.city].filter(Boolean).join(' '),
    evidence:listing?.verifiedVenue?'documented':listing?'listing':street!==a.street.replace(/^ul\.?\s+/i,'')?'corrected-building':'building',
    matchedTitle:listing?.verifiedVenue?s.printedTitle:undefined,verifiedAddress:!!listing?.verifiedVenue,
    source:listing?.source,credit:listing?.verifiedVenue?listing.credit:listing?'GUGiK · справочник':'GUGiK',type:'house',score:500,
    sourceId:'GUGiK:'+p.simc+'/'+p.ulic+'/'+p.number}
}
