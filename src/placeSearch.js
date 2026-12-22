import {indexNames,searchOsmIndex} from './osmIndex.js'
import {readLimitedJson} from './limitedJson.js'
import {createSourceHealth,createResponseCache} from './sourceHealth.js'
const FOOD = /\b(kebab|restaurant|restauracja|cafe|coffee|bar|pizza|bistro|bakery|piekarnia|grill|sushi|burger|ramen|food|jedzenie|lody|cukiernia|pub|tea|herbaciarnia|fit\s*cake)\b|café(?=\s|$)/i;
const NOISE = /(реклама|рекламодатель|getyourguide|входные билеты|advert|sponsored|обзор|отзывы|информация|проложить маршрут|сохранить|поделиться|подписаться|смотреть снова|телефон|website|menu|photos?|лайк|комментар|reels?|followers?|following|просмотр|перевод|więcej|obserwuj|polubień|godziny otwarcia|open now|closed|закрыто|откроется|круглосуточно|самовывоз|магазин сувениров|я владелец компании|ваша история карт|скачать приложение)/i;
const NAV_UI = /^(обзор|билеты|отзывы|информация|меню|overview|reviews?|information|tickets?|route|save|share|photos?)$/i;
const CATEGORY = /(достопримечательност|историческ.*памятник|природн.*заповедник|музей истории|супермаркет|кондитерск.*магазин|морской музей|museum|nature reserve|historic|tourist attraction)/i;
const GENERIC = new Set(["muzeum","museum","park","villa","hotel","restauracja","restaurant","cafe","coffee","kebab","skit","projekt","centrum","warszawa","warsaw","polska","poland","miejsce","zabytek","reserve","nature"]);
const BRANDS = {ald1:"ALDI",aldl:"ALDI",aidi:"ALDI",aldi:"ALDI",l1dl:"LIDL",lid1:"LIDL",lidl:"LIDL",bubella:"Bubbella",bubbella:"Bubbella",rostkebab:"Rost Kebab",fitcake:"Fit Cake",zabka:"Żabka"};

const ENTITY_RULES = [
  {re:/museum of martyrdom of polish vill|mauzoleum martyrologii wsi polsk|michni[oó]w/i,names:["Mauzoleum Martyrologii Wsi Polskich w Michniowie","Museum of Martyrdom of Polish Village Michniów"],kind:"landmark",city:"Michniów"},
  {re:/kadzielnia nature reserve|rezerwat przyrody kadzielnia|\bkadzielnia\b/i,names:["Rezerwat przyrody Kadzielnia","Kadzielnia Nature Reserve"],kind:"landmark",city:"Kielce"},
  {re:/варшавск.*цитадел|cytadela warszaw/i,names:["Cytadela Warszawska"],kind:"landmark",city:"Warszawa"},
  {re:/варшавск.*барбакан|барбакан.*варшав|barbakan warszaw/i,names:["Barbakan Warszawski"],kind:"landmark",city:"Warszawa"},
  {re:/музей.*варшавск.*восстан|варшавск.*восстан|muzeum powstania warszaw/i,names:["Muzeum Powstania Warszawskiego"],kind:"landmark",city:"Warszawa"},
  {re:/музей.*польск.*евре|muzeum historii (?:ż|z)yd[oó]w|polin/i,names:["Muzeum Historii Żydów Polskich POLIN","POLIN"],kind:"landmark",city:"Warszawa"},
  {re:/\blas kabacki\b/i,names:["Las Kabacki"],kind:"landmark",city:"Warszawa"},
  {re:/парк.*фонтан|multimedialn.*fontann/i,names:["Multimedialny Park Fontann"],kind:"landmark",city:"Warszawa"},
  {re:/muzeum zabawek.*karpacz|музей (?:игрушек|іграшок).*карпач/i,names:["Muzeum Zabawek w Karpaczu"],kind:"landmark",city:"Karpacz"},
  {re:/озеро нароч|возера нарач/iu,names:["возера Нарач"],kind:"landmark",city:"Беларусь"},
  {re:/брасла[ўуск]*.*аз[еёёа]р|braslav.*lake/iu,names:["Нацыянальны парк Браслаўскія азёры"],kind:"landmark",city:"Беларусь"},
  {re:/villa la fleur/i,names:["Villa la Fleur"],kind:"landmark",city:"Konstancin-Jeziorna"},
  {re:/villa brzozow.*gaj/i,names:["Villa Brzozowy Gaj"],kind:"lodging",city:""},
  {re:/skit.*odrynk/i,names:["Skit w Odrynkach","Skit Świętych Antoniego i Teodozjusza Pieczerskich w Odrynkach"],kind:"landmark",city:"Odrynki"},
  {re:/projekt riese|g[oó]ry sowie/i,names:["Projekt Riese Góry Sowie","Podziemne Miasto Osówka","Włodarz Projekt Riese","Kompleks Rzeczka"],kind:"group",city:""},
  {re:/sztolnie walimskie.*rzeczka/i,names:["Kompleks Rzeczka"],kind:"landmark",city:""},
  {re:/\bmorskie oko\b/i,names:["Morskie Oko"],kind:"landmark",city:"Zakopane"},
  {re:/czarny staw (?:under|pod) rys/i,names:["Czarny Staw pod Rysami"],kind:"landmark",city:"Zakopane"},
  {re:/дар поморья|dar pomorza/i,names:["Dar Pomorza"],kind:"landmark",city:"Gdynia"},
  {re:/emigration museum gdynia|muzeum emigracji w gdyni/i,names:["Muzeum Emigracji w Gdyni","Emigration Museum Gdynia"],kind:"landmark",city:"Gdynia"},
  {re:/\bfit\s*cake\b/i,names:["Fit Cake"],kind:"food",city:"Warszawa"},
  {re:/\bbubb?ella\b/i,names:["Bubbella"],kind:"food",city:"Warszawa"},
  {re:/\brost\s*kebab\b/i,names:["Rost Kebab"],kind:"food",city:"Warszawa"},
  {re:/\b(?:aldi|ald1|aldl|aidi)\b/i,names:["ALDI"],kind:"brand",city:""},
  {re:/\b(?:lidl|l1dl|lid1)\b/i,names:["LIDL"],kind:"brand",city:""},
];

const uniq = values => [...new Set(values.filter(Boolean).map(v=>String(v).trim()).filter(Boolean))];
const norm = value => String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\p{L}\p{N} /+.'-]/gu," ").replace(/\s+/g," ").trim();
const tokens = value => norm(value).split(" ").filter(v=>v.length>1);
const keyTokens = value => tokens(value).filter(v=>!GENERIC.has(v)&&!/^\d+$/.test(v));
const clean = value => String(value||"").replace(/[©®™|]/g," ").replace(/\s+/g," ").trim();
const normalizeName = value => BRANDS[norm(value).replace(/\s/g,"")] || clean(value);

function charDice(a,b){a=norm(a).replace(/\s/g,"");b=norm(b).replace(/\s/g,"");if(!a||!b)return 0;if(a===b)return 1;const grams=x=>{const out=[];for(let i=0;i<x.length-1;i++)out.push(x.slice(i,i+2));return out};const A=grams(a),B=grams(b),used=new Set();let hit=0;for(const g of A){const i=B.findIndex((x,j)=>x===g&&!used.has(j));if(i>=0){used.add(i);hit++}}return 2*hit/Math.max(1,A.length+B.length)}
function similarity(a,b){const A=tokens(a),B=tokens(b);if(!A.length||!B.length)return 0;const hit=A.filter(x=>B.some(y=>x===y||x.startsWith(y)||y.startsWith(x)||charDice(x,y)>.72)).length/A.length;return Math.max(hit,charDice(a,b)*.82)}
export function normalizeCity(text){const n=norm(text),forms=[["karpaczu","Karpacz"],["karpacz","Karpacz"],["карпаче","Karpacz"],["варшаве","Warszawa"],["варшава","Warszawa"],["варшаві","Warszawa"],["варшаву","Warszawa"],["warszawie","Warszawa"],["warszawa","Warszawa"],["warsaw","Warszawa"],["кракове","Kraków"],["кракові","Kraków"],["краков","Kraków"],["krakowie","Kraków"],["krakow","Kraków"],["wroclawiu","Wrocław"],["вроцлаві","Wrocław"],["вроцлав","Wrocław"],["wroclaw","Wrocław"],["гданськ","Gdańsk"],["гданьск","Gdańsk"],["gdansku","Gdańsk"],["gdansk","Gdańsk"],["познань","Poznań"],["poznaniu","Poznań"],["poznan","Poznań"],["пясечно","Piaseczno"],["piasecznie","Piaseczno"],["piaseczno","Piaseczno"],["gdyni","Gdynia"],["гдыня","Gdynia"],["gdynia","Gdynia"],["kielce","Kielce"],["кильце","Kielce"],["zakopane","Zakopane"],["закопане","Zakopane"],["michniowie","Michniów"],["michniow","Michniów"],["одринках","Odrynki"],["одрынки","Odrynki"],["odrynkach","Odrynki"],["odrynki","Odrynki"],["немодлин","Niemodlin"],["niemodlinie","Niemodlin"],["konstancin jeziorna","Konstancin-Jeziorna"]];for(const [from,to] of forms)if(n.includes(from))return to;
  if(/^[a-z]{7,20}$/.test(n)){
    const near=(a,b)=>{
      if(Math.abs(a.length-b.length)>1)return false
      let i=0,j=0,edits=0
      while(i<a.length&&j<b.length){
        if(a[i]===b[j]){i++;j++;continue}
        if(++edits>1)return false
        if(a.length>=b.length)i++
        if(b.length>=a.length)j++
      }
      return edits+(a.length-i)+(b.length-j)<=1
    }
    const matches=[...new Set(forms.map(([,to])=>to))].filter(to=>near(n,norm(to)))
    if(matches.length===1)return matches[0]
  }
  return ""}
const OCR_DATE = /\b(?:\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря|stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|wrzesnia|października|pazdziernika|listopada|grudnia|january|february|march|april|may|june|july|august|september|october|november|december)\b|20\d{2}\s*(?:г\.?|года|r\.?))|\b\d{1,2}[:.]\d{2}\b/i;
const SOCIAL_HANDLE = /@|_/u;
const matchedRule = text => {
  const normalized=clean(text).replace(/\s+/g," ");
  return ENTITY_RULES.find(rule=>rule.re.test(normalized)) || null;
};
const TITLE_TYPE=/\b(?:museum|muzeum|zamek|castle|palace|pałac|palac|church|kościół|kosciol|кост[её]л|музей|замок|hotel|villa|willa|marina|restaurant|restauracja|kebab|cafe|café|kawiarnia|supermarket|sklep|park|ski arena|rezerwat|reserve|zamek|farm|farma|alpaki)\b/i;
function titleScore(value,city){
  const words=tokens(value),keys=keyTokens(value),hasType=TITLE_TYPE.test(value),candidateCity=normalizeCity(value),expectedCity=normalizeCity(city);
  if(!words.length)return -100;
  if(expectedCity&&candidateCity===expectedCity&&!hasType&&words.length<=2)return -100;
  let score=Math.min(keys.length,4)*10;
  if(hasType)score+=24;
  if(words.length>=2&&words.length<=5)score+=8;
  if(/\b(?:w|in|of|at|the|and|ul|ulica)$/i.test(String(value).trim()))score-=18;
  if(words.length>4)score-=(words.length-4)*12;
  score-=(String(value).match(/[^\p{L}\d\s.'’-]/gu)||[]).length*6;
  if(expectedCity&&candidateCity===expectedCity)score-=hasType?24:35;
  return score;
}
export function rankSearchNames(signals,limit=5){
  const trusted=[...(signals.rule?.names||[]),signals.business?.name].filter(Boolean),trustedKeys=new Set(trusted.map(norm));
  const ranked=uniq(signals.names||[]).filter(value=>!trustedKeys.has(norm(value))).map((value,index)=>({value,index,score:titleScore(value,signals.city)})).sort((a,b)=>b.score-a.score||a.index-b.index);
  return uniq([...trusted,...ranked.map(item=>item.value)]).slice(0,limit);
}

function looksLikeAddress(line){if(OCR_DATE.test(line))return false;return /\b(?:\d{2}-\d{3}|\d{5})\b/.test(line)||/\b(?:ul\.?|ulica|aleja|al\.?|plac|pl\.?|street|road|avenue|boulevard|blvd|dolina)\b|(?:вуліца|улица)/iu.test(line)||/[\p{L}.-]+(?:\s+[\p{L}.-]+)*\s+\d+[A-Za-z]?(?:\/[A-Za-z0-9]+)?/u.test(line)}
function lineScore(line,index,rule){const letters=(line.match(/[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźżА-Яа-яЁё]/g)||[]).length;let score=0;if(letters>=3)score+=15;if(index<12)score+=10;if(line.length>=3&&line.length<=68)score+=8;if(/^[A-ZĄĆĘŁŃÓŚŹŻА-ЯЁ0-9][\p{L}0-9 &.'()\/-]{2,60}$/u.test(line))score+=8;if(rule?.re.test(line))score+=100;if(NOISE.test(line)||NAV_UI.test(line)||CATEGORY.test(line)||OCR_DATE.test(line)||looksLikeAddress(line)||/https?:|\d+\s*(zł|pln|€|\$)|\(?\d[\d\s]{5,}\)?/.test(line))score-=100;if(line.split(" ").length>9)score-=20;return score}

export function extractSignals(text){
  const raw=String(text||""),lines=uniq(raw.split(/\r?\n/).map(clean).filter(line=>line.length>1)),rule=matchedRule(raw),postal=lines.filter(line=>/\b\d{2}-\d{3}\b/.test(line)),streetLines=lines.filter(line=>!NOISE.test(line)&&looksLikeAddress(line));
  const addresses=uniq([...(rule?.address?[rule.address]:[]),...streetLines,...streetLines.flatMap(street=>postal.filter(post=>post!==street).map(post=>`${street}, ${post}`)),...postal]);
  const scored=lines.map((line,index)=>({line:normalizeName(line),score:lineScore(line,index,rule)})).filter(x=>x.score>4).sort((a,b)=>b.score-a.score);
  const business=extractBusinessStructure(raw,lines,rule),isBusiness=!['landmark','group'].includes(rule?.kind)&&["brand","food","lodging","airport","service"].includes(business.type);
  const names=uniq([...(rule?.names||[]),...(isBusiness?[business.name]:[]),...scored.slice(0,8).map(x=>x.line)]),cities=uniq([...(isBusiness?[business.city]:[]),rule?.city,...lines.map(normalizeCity)]).filter(Boolean),coord=raw.match(/(-?\d{1,2}[.,]\d{4,})\s*[,; ]\s*(-?\d{1,3}[.,]\d{4,})/);
  return{names,addresses:uniq([...(isBusiness?[business.fullAddress]:[]),...addresses]),city:cities[0]||"",coords:coord?{lat:Number(coord[1].replace(",",".")),lng:Number(coord[2].replace(",","."))}:null,isFood:isBusiness&&business.type==="food"||FOOD.test(raw),raw,rule,business:isBusiness?business:null};
}


// Business-only structured OCR. Landmark rules below are intentionally unchanged.
const BUSINESS_TYPES={
  brand:/\b(aldi|lidl|biedronka|zabka|żabka|carrefour|kaufland|auchan|netto|dino|intermarche|leclerc)\b/i,
  food:/\b(kebab|cafe|coffee|restauracja|restaurant|bar|bistro|pizza|sushi|burger|ramen|cake|cukiernia|piekarnia|herbaciarnia|tea|roll|grill)\b|café(?=\s|$)/i,
  lodging:/\b(villa|willa|hotel|pałac|palac|resort|apartament|hostel|pensjonat|marina)\b/i,
  airport:/\b(lotnisko|airport|port lotniczy)\b/i,
  service:/\b(kajaki|kayak|wypożyczalnia|rental|farma|alpaka|alpaki|salon|studio|centrum)\b/i
};
const BUSINESS_ALIAS=[
  [/\b(?:ald1|aldl|aidi|aldi)\b/i,"ALDI"],
  [/\b(?:l1dl|lid1|lidl)\b/i,"LIDL"],
  [/\bbubb?ella\b/i,"Bubbella"],
  [/\brost\s*kebab\b/i,"Rost Kebab"],
  [/\bfit\s*cake\b/i,"Fit Cake"],
  [/\bhong\s*ha\b/i,"Hong Ha"]
];
const BUSINESS_UI=/(google|maps|instagram|facebook|reklama|реклама|обзор|отзывы|информация|маршрут|сохранить|поделиться|подписаться|открыто|закрыто|open now|closed|телефон|website|photos?|menu|доставка|самовывоз|владелец|история карт|похожие места|предложить изменение)/i;
const BUSINESS_CATEGORY_LINE=/^(?:supermarket|supemarket|sklep|market|restauracja|restaurant|kawiarnia|cafe|kebab|hotel|willa|villa|port lotniczy|międzynarodowy port lotniczy|wypożyczalnia kajaków|farma alpak|atrakcja turystyczna)$/iu;
const STREET_PREFIX=/^(?:ul\.?|ulica|aleja|al\.?|plac|pl\.?|rondo|osiedle|os\.?|street|road|avenue|вуліца|улица)\s+/iu;
function normalizeBusinessName(line){
  const cleaned=clean(line).replace(/^[^\p{L}\d]+|[^\p{L}\d)]+$/gu,"").trim();
  for(const [re,name] of BUSINESS_ALIAS)if(re.test(cleaned))return name;
  return cleaned;
}
function normalizeHouse(value){return norm(value).replace(/\s/g,"").replace(/lok\.?|unit|apt\.?/g,"/")}
function normalizeStreet(value){return norm(value).replace(STREET_PREFIX,"").replace(/\b(?:polska|poland)\b/g,"").replace(/\s+/g," ").trim()}
function cityFromLine(line){
  const known=normalizeCity(line); if(known)return known;
  const value=clean(line),postal=value.match(/\b(?:\d{2}-\d{3}|\d{5})\s+([\p{L} .'-]{2,45})/u);
  if(postal)return postal[1].replace(/[,.;].*$/,"").trim();
  const trailing=value.match(/,\s*([\p{L}][\p{L} .'-]{1,44})$/u);
  return trailing?trailing[1].trim():"";
}
function parseAddressParts(value){
  const raw=clean(value),postcode=(raw.match(/\b(?:\d{2}-\d{3}|\d{5})\b/)||[])[0]||"",city=cityFromLine(raw);
  let body=raw.replace(/\b(?:\d{2}-\d{3}|\d{5})\b/g," ").replace(new RegExp(city.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"i")," ").replace(/\b(?:Polska|Poland)\b/ig," ").replace(/[,;]+/g," ").replace(/\s+/g," ").trim();
  const first=body.match(/^(\d+[A-Za-z]?)\s+(.+)$/u);
  if(first)body=first[2]+" "+first[1];
  const hm=body.match(/(.+?)\s+(\d+[A-Za-z]?(?:\s*\/\s*[A-Za-z0-9]+)?)(?:\s|$)/u);
  const street=hm?hm[1].replace(STREET_PREFIX,"").trim():body.replace(STREET_PREFIX,"").trim();
  const house=hm?hm[2].replace(/\s/g,""):"";
  return{street,house,postcode,city,fullAddress:[[street,house].filter(Boolean).join(" "),[postcode,city].filter(Boolean).join(" ")].filter(Boolean).join(", ")};
}
function isBusinessTitle(line){
  if(!line||line.length<2||line.length>78||SOCIAL_HANDLE.test(line)||BUSINESS_UI.test(line)||NAV_UI.test(line)||CATEGORY.test(line)||BUSINESS_CATEGORY_LINE.test(line)||OCR_DATE.test(line)||looksLikeAddress(line)||NAV_UI.test(line)||CATEGORY.test(line)||BUSINESS_CATEGORY_LINE.test(line)||looksLikeAddress(line))return false;
  if(/https?:|\b\d{2}-\d{3}\b|\d+\s*(zł|pln|€|\$)|\(?\d[\d\s]{5,}\)?/i.test(line))return false;
  return(line.match(/[\p{L}]/gu)||[]).length>=2;
}
function inferBusinessType(name,raw,rule){
  if(rule?.kind&&rule.kind!=="landmark"&&rule.kind!=="group")return rule.kind;
  const value=`${name} ${raw}`;
  for(const [type,re] of Object.entries(BUSINESS_TYPES))if(re.test(value))return type;
  return"other";
}
function addressWindows(lines){
  const out=[];
  const anchored=line=>/\b(?:\d{2}-\d{3}|\d{5})\b/.test(line)||/\b(?:ul\.?|ulica|aleja|al\.?|plac|pl\.?|rondo|osiedle|os\.?|street|road|avenue|boulevard|blvd)\b|(?:вуліца|улица)/iu.test(line)||/[\p{L}.-]+(?:\s+[\p{L}.-]+)*\s+\d+[A-Za-z]?(?:\/[A-Za-z0-9]+)?/u.test(line);
  for(let i=0;i<lines.length;i++)for(let size=1;size<=3;size++){
    if(!anchored(lines[i]))continue;
    const group=lines.slice(i,i+size).join(", ");
    if(!OCR_DATE.test(group)&&!/\b\d+\s*(?:zł|pln|€|\$|зл|грн|₽)/i.test(group)&&looksLikeAddress(group))out.push(group);
  }
  for(let i=1;i<lines.length;i++)if(/\b(?:\d{2}-\d{3}|\d{5})\b/.test(lines[i])&&anchored(lines[i-1])&&!OCR_DATE.test(lines[i-1]))out.push(lines[i-1]+", "+lines[i]);
  return uniq(out);
}
function extractBusinessStructure(raw,lines,rule){
  const cleanLines=lines.map(clean).filter(Boolean);
  let name="";
  for(const line of cleanLines){if(BUSINESS_ALIAS.some(([re])=>re.test(line))){name=normalizeBusinessName(line);break}}
  if(!name&&rule&&["brand","food","lodging","airport","service"].includes(rule.kind))name=rule.names?.[0]||"";
  if(!name){
    const candidates=cleanLines.map((line,index)=>{const normalized=normalizeBusinessName(line);let score=isBusinessTitle(line)?40:0;if(index<12)score+=18;if(Object.values(BUSINESS_TYPES).some(re=>re.test(line)))score+=30;if(line.split(/\s+/).length<=6)score+=8;return{line:normalized,score}}).filter(x=>x.score>44).sort((a,b)=>b.score-a.score);
    name=candidates[0]?.line||"";
  }
  const parsed=addressWindows(cleanLines).map(value=>({...parseAddressParts(value),source:value})).filter(a=>a.street||a.postcode).filter(a=>(a.street.match(/[\p{L}]/gu)||[]).length>=4&&(a.house||a.postcode)&&(a.postcode||/\b(?:ul\.?|aleja|al\.?|plac|pl\.?|rondo|osiedle|os\.?|street|road|avenue)\b/i.test(a.source)||a.street.split(/\s+/).some(word=>word.length>=5))&&!BUSINESS_UI.test(a.street)&&!BUSINESS_CATEGORY_LINE.test(a.street)&&!/\b\d+[,.]\d+\b/.test(a.street));
  parsed.sort((a,b)=>{const qa=(Boolean(a.house)*20+Boolean(a.postcode)*10+Boolean(a.city)*8)-(a.street.split(/\s+/).length>4?10:0);const qb=(Boolean(b.house)*20+Boolean(b.postcode)*10+Boolean(b.city)*8)-(b.street.split(/\s+/).length>4?10:0);return qb-qa||a.street.length-b.street.length});
  const best=parsed[0]||{street:"",house:"",postcode:"",city:"",fullAddress:""};
  const city=best.city||cleanLines.map(normalizeCity).find(Boolean)||rule?.city||"";
  const fullAddress=[[best.street,best.house].filter(Boolean).join(" "),[best.postcode,city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const type=inferBusinessType(name,raw,rule);
  return{name,street:best.street,house:best.house,postcode:best.postcode,city,fullAddress,type,complete:Boolean(name&&(best.street||best.postcode))};
}
const FETCH_CACHE=createResponseCache();
const IN_FLIGHT=new Map();
const LAST_SEARCH_TRACE=[];
export function getSearchTrace(){return [...LAST_SEARCH_TRACE]}
const blockedSources=new Map()
const sourceHealth=createSourceHealth()
const sourceGroup=url=>/^https:\/\/(?:qlever\.dev|qlever\.cs\.uni-freiburg\.de)\//.test(url)?'qlever':new URL(url).hostname
async function fetchJson(url,timeout=10000){
  const source=sourceGroup(url)
  const cached=FETCH_CACHE.get(url)
  if(cached!==undefined)return cached
  if(IN_FLIGHT.has(url))return IN_FLIGHT.get(url);
  if((blockedSources.get(source)||0)>Date.now()||sourceHealth.blocked(url)||sourceHealth.blocked(source))return null
  LAST_SEARCH_TRACE.push(url);
  const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);
  const request=(async()=>{try{const r=await fetch(url,{signal:c.signal,headers:{"Accept-Language":"pl,en,ru"}});
    if(r.status===429){blockedSources.set(source,Date.now()+60000);return null}
    if(!r.ok){if(r.status>=500)sourceHealth.timeout(source);return null}const d=await readLimitedJson(r);sourceHealth.success(url);sourceHealth.success(source);FETCH_CACHE.set(url,d);return d}
    catch{sourceHealth.timeout(url);sourceHealth.timeout(source);return null}})();
  IN_FLIGHT.set(url,request);
  request.finally(()=>{clearTimeout(t);IN_FLIGHT.delete(url)});
  return request;
}
function officialAddress(item){const a=item.address||{};return[[a.road||a.pedestrian||a.square||a.neighbourhood,a.house_number].filter(Boolean).join(" "),[a.postcode,a.city||a.town||a.village||a.municipality].filter(Boolean).join(" ")].filter(Boolean).join(", ")||item.display_name||""}
function officialName(item){const a=item.address||{};return item.name||item.namedetails?.name||a.attraction||a.museum||a.amenity||a.historic||""}
function photonRecord(feature){
  const p=feature?.properties||{},[lon,lat]=feature?.geometry?.coordinates||[]
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null
  const address={road:p.street,house_number:p.housenumber,postcode:p.postcode,
    city:p.city,town:p.town,village:p.village,municipality:p.county,country_code:p.countrycode}
  return {name:p.name,lat,lon,address,type:p.osm_value||'',osm_type:p.osm_type,osm_id:p.osm_id}
}
export async function reverse(lat,lng){
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw Error("Неверные координаты")
  const data=await fetchJson(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`)
  const item=data?.features?.map(photonRecord).find(Boolean)
  if(!item)throw Error("Не удалось определить адрес")
  const a=item.address
  return{address:officialAddress(item),city:a.city||a.town||a.village||a.municipality||""}
}
async function photon(query,poland,timeout=10000){const p=new URLSearchParams({q:query,limit:"15"});if(poland)p.append("countrycode","PL");const d=await fetchJson(`https://photon.komoot.io/api/?${p}`,timeout);return d?.features||[]}
// Legacy callers consume address records. Photon supplies them without using
// the public Nominatim service; identical Photon requests share the cache.
async function addressRecords(query,poland,timeout=2500){
  return (await photon(query,poland,timeout)).map(photonRecord).filter(Boolean)
}
async function osmName(signals,globalFeatures=null){
  const title=signals.business?.name||signals.printedTitle;
  if(!title||naturalType(title))return null;
  const short=shortPlaceTitle(title);
  const query=[short,signals.city&&!norm(short).includes(norm(signals.city))?signals.city:''].filter(Boolean).join(' ');
  const features=globalFeatures&&query===primaryQuery(signals)?globalFeatures:await photon(query,false,2500)
  const data=features.map(f=>{
    const p=f.properties||{},[lon,lat]=f.geometry?.coordinates||[];
    return {name:p.name,lat,lon,type:p.osm_value,address:{city:p.city||p.town||p.village},display_name:[p.street,p.housenumber,p.city,p.country].filter(Boolean).join(', ')};
  });
  const expected=norm(short).split(' ').filter(word=>word.length>=4&&!['hotel','zamek','villa','willa'].includes(word));
  return data.filter(row=>row&&typeof row==='object').filter(row=>{
    const name=norm(officialName(row)),city=normalizeCity(row.address?.city)||row.address?.city;
    return name&&Number.isFinite(Number(row.lat))&&Number.isFinite(Number(row.lon))
      &&(name===norm(short)||expected.length>=2&&expected.every(word=>name.split(' ').includes(word)))
      &&(name===norm(short)||!signals.city||norm(city)===norm(signals.city)||expected.length>=2);
  }).slice(0,5).map(row=>({
    name:officialName(row),address:row.display_name||'',city:row.address?.city||'',
    lat:Number(row.lat),lng:Number(row.lon),country:row.address?.country_code||'',
    type:row.type||row.category||'',evidence:'name',credit:'© OpenStreetMap contributors'
  }))[0]||null;
}
const shortPlaceTitle=title=>title.replace(/^(Zamek)\s+\p{L}+\s+(w|we)\s+/iu,'$1 $2 ');
async function wiki(query,lang,timeout=10000,extract=false){const p=new URLSearchParams({action:"query",generator:"search",gsrsearch:query,gsrlimit:extract?"1":"6",prop:extract?"coordinates|description|extracts":"coordinates|description",format:"json",origin:"*"});if(extract)p.set("explaintext","1");const d=await fetchJson(`https://${lang}.wikipedia.org/w/api.php?${p}`,timeout);return Object.values(d?.query?.pages||{}).filter(page=>page.coordinates?.[0])}
async function wikiLodging(signals){
  if(signals.business?.type!=='lodging')return null
  const distinctive=keyTokens(signals.business.name).filter(w=>!['hotel','palac','pałac','villa','willa','pensjonat'].includes(w))
  if(!distinctive.length||distinctive.join('').length<8)return null
  const pages=await wiki(distinctive.join(' '),'pl',2500,true)
  const matches=pages.filter(page=>distinctive.every(w=>norm(page.title+(w.length>=6?' '+(page.extract||''):'')).split(/[^\p{L}\p{N}]+/u).includes(w))
    &&/pałac|palac|hotel|willa|pensjonat|dwór|dwor/iu.test(page.title)
    &&Number.isFinite(page.coordinates[0].lat)&&Number.isFinite(page.coordinates[0].lon))
  if(matches.length!==1)return null
  const page=matches[0],point=page.coordinates[0]
  return{name:signals.business.name,address:page.description||page.title,city:signals.city||'',
    lat:point.lat,lng:point.lon,country:'',type:'lodging',evidence:'name',sourceId:`wikipedia:${page.pageid}`,credit:'Wikipedia'}
}
async function wikiExactLandmark(signals){
  const title=shortPlaceTitle(signals.printedTitle);
  const pages=await wiki(title,'pl',2500);
  const page=pages.find(item=>norm(item.title)===norm(title));
  const point=page?.coordinates?.[0];
  if(!Number.isFinite(point?.lat)||!Number.isFinite(point?.lon))return null;
  return{name:page.title,address:page.description||'',city:signals.city||'',lat:point.lat,lng:point.lon,
    country:'',type:'landmark',evidence:'name',sourceId:`wikipedia:${page.pageid}`,credit:'Wikipedia'};
}
async function wikiLandmarkCandidates(signals){
  const names=signals.rule?.names?.slice(0,2)||[signals.printedTitle].filter(Boolean)
  if(!names.length)return []
  if(!signals.rule&&naturalType(signals.printedTitle)){
    const title=signals.printedTitle
    const languages=/\p{Script=Cyrillic}/u.test(title)?(/[іїєґ]/iu.test(title)?['uk','ru']:['ru','uk'])
      :/[ąćęłńóśźż]/iu.test(title)?['pl','en']:['en','pl']
    const naturalKey=value=>norm(value.split('(')[0]).split(' ').filter(word=>
      !/^(?:lake|jezioro|озеро|возера|forest|las|puszcza|лес|ліс|пуща|пушча|пущча|national|park|narodowy|национальный|національний|парк)$/iu.test(word)).join(' ')
    const key=naturalKey(title)
    for(const lang of languages){
      const params=new URLSearchParams({action:'query',titles:names.join('|'),
        prop:'coordinates|description',format:'json',origin:'*'})
      const data=await fetchJson(`https://${lang}.wikipedia.org/w/api.php?${params}`,1200)
      const hits=Object.values(data?.query?.pages||{}).filter(page=>
        names.some(name=>norm(name)===norm(page.title))&&
        naturalDescriptionMatches(signals.printedTitle,page.description)&&
        Number.isFinite(page.coordinates?.[0]?.lat)&&Number.isFinite(page.coordinates?.[0]?.lon))
        .map(page=>({name:page.title,address:page.description||'',city:'',lat:page.coordinates[0].lat,
          lng:page.coordinates[0].lon,country:'',type:'landmark',evidence:'name',
          requiresChoice:true,sourceId:`wikipedia:${lang}:${page.pageid}`,credit:'Wikipedia'}))
      if(hits.length)return hits
      if(!data||key.length<4)continue
      const pages=await wiki(title,lang,1200)
      const found=pages.filter(page=>naturalKey(page.title)===key&&
        naturalDescriptionMatches(title,page.title+' '+(page.description||'')))
        .map(page=>({name:page.title,address:page.description||'',city:'',lat:page.coordinates[0].lat,
          lng:page.coordinates[0].lon,country:'',type:'landmark',evidence:'name',requiresChoice:true,
          sourceId:`wikipedia:${lang}:${page.pageid}`,credit:'Wikipedia'}))
      if(found.length)return found
    }
    return []
  }
  if(naturalType(signals.printedTitle)){
    const params=new URLSearchParams({action:'query',titles:names.join('|'),
      prop:'coordinates|description',format:'json',origin:'*'})
    const data=await fetchJson('https://pl.wikipedia.org/w/api.php?'+params,1800)
    const exact=Object.values(data?.query?.pages||{}).filter(page=>
      names.some(name=>norm(name)===norm(page.title))&&
      naturalDescriptionMatches(signals.printedTitle,page.description)&&
      Number.isFinite(page.coordinates?.[0]?.lat)&&Number.isFinite(page.coordinates?.[0]?.lon))
    if(exact.length)return exact.map(page=>({name:page.title,address:page.description||'',
      city:signals.city||'',lat:page.coordinates[0].lat,lng:page.coordinates[0].lon,
      country:'',type:'landmark',evidence:'name',sourceId:'wikipedia:'+page.pageid,credit:'Wikipedia'}))
  }
  for(const lang of ['pl','en']){
    const pages=(await Promise.all(names.map(name=>wiki(name,lang,2500)))).flat()
    const hits=pages.flatMap(page=>{
      const label=page.title+' '+(page.description||'')
      const score=Math.max(...names.map(name=>nameStrength(name,page.title,label)),0)
      const point=page.coordinates?.[0]
      if(!naturalDescriptionMatches(signals.printedTitle,page.description))return []
      if(score<.56||!Number.isFinite(point?.lat)||!Number.isFinite(point?.lon))return []
      return [{name:page.title,address:page.description||'',city:signals.city||'',
        lat:point.lat,lng:point.lon,country:'',type:'landmark',evidence:'name',
        sourceId:'wikipedia:'+page.pageid,credit:'Wikipedia',score}]
    })
    if(hits.length){
      const relevant=preferExactNatural(signals.printedTitle,names,hits)
      return [...new Map(relevant.sort((a,b)=>b.score-a.score)
        .map(hit=>[hit.sourceId,hit])).values()].slice(0,4)
    }
  }
  return []
}
async function wikiRiese(names){
  const p=new URLSearchParams({action:'parse',page:'Project_Riese',prop:'wikitext',format:'json',origin:'*'})
  const data=await fetchJson(`https://en.wikipedia.org/w/api.php?${p}`,2500)
  const source=data?.parse?.wikitext?.['*']||''
  const sections=source.split(/^={2,4}\s*(.+?)\s*={2,4}\s*$/m)
  return names.flatMap(name=>{
    const key=name.split(' ').filter(word=>!['Projekt','Riese'].includes(word)).at(-1)
    for(let i=1;i<sections.length;i+=2){
      if(!norm(sections[i]).includes(norm(key)))continue
      const m=sections[i+1]?.match(/\{\{coord\|(\d{1,2})\|(\d{1,2})\|([\d.]+)\|([NS])\|(\d{1,3})\|(\d{1,2})\|([\d.]+)\|([EW])/i)
      if(!m)continue
      const lat=(+m[1]+m[2]/60+m[3]/3600)*(m[4].toUpperCase()==='S'?-1:1)
      const lng=(+m[5]+m[6]/60+m[7]/3600)*(m[8].toUpperCase()==='W'?-1:1)
      if(Math.abs(lat)>90||Math.abs(lng)>180)continue
      return [{name,address:'',city:'',lat,lng,type:'landmark',evidence:'group',
        sourceId:'wikipedia:Project_Riese#'+key,credit:'Wikipedia'}]
    }
    return []
  })
}
// Coordinates from the Project Riese Wikipedia sections, verified in the live
// search. These are separate sites, so the user must choose one.
const rieseSites=[
  ['Osówka Projekt Riese',50.6727777777778,16.4205555555556,'Osówka'],
  ['Włodarz Projekt Riese',50.7022222222222,16.4177777777778,'Włodarz'],
  ['Sztolnie Walimskie Rzeczka',50.6886111111111,16.4444444444444,'Rzeczka']
]
export function documentedRieseSites(){
  return rieseSites.map(([name,lat,lng,key])=>({name,lat,lng,address:'',city:'',type:'landmark',
    evidence:'group',sourceId:'wikipedia:Project_Riese#'+key,credit:'Wikipedia',
    source:'https://en.wikipedia.org/wiki/Project_Riese'}))
}
function kind(name,rule){if(rule?.kind)return rule.kind;const business=inferBusinessType(name,name,null);if(business!=="other")return business;const n=norm(name);if(/muzeum|museum|barbakan|park|fontann|zamek|palac|pomnik|skit|riese|reserve|rezerwat|citadel|cytadela|morskie oko|czarny staw|dar pomorza/.test(n))return"landmark";return"other"}
function resultType(p){return norm([p.osm_value,p.type,p.osm_key].filter(Boolean).join(" "))}
function compatible(type,target){const t=norm(type);if(target==="lodging"&&/museum|muzeum|memorial/.test(t))return false;if((target==="food"||target==="brand")&&/museum|historic|memorial|monument/.test(t))return false;return true}
function nameStrength(query,name,address){const base=similarity(query,`${name} ${address}`),keys=keyTokens(query),hay=norm(`${name} ${address}`),required=keys.length?keys.filter(x=>hay.includes(x)||tokens(hay).some(y=>charDice(x,y)>.75)).length/keys.length:base;return Math.max(base,required*.92)}
function photonCandidate(feature,signals,polandPass){const p=feature.properties||{},c=feature.geometry?.coordinates||[],name=p.name||p.street||signals.names[0]||"Место",address=[[p.street,p.housenumber].filter(Boolean).join(" "),[p.postcode,p.city||p.town||p.village||p.county].filter(Boolean).join(" ")].filter(Boolean).join(", ")||[name,p.city,p.country].filter(Boolean).join(", "),city=p.city||p.town||p.village||p.county||"",nameMatch=Math.max(...signals.names.map(n=>nameStrength(n,name,address)),0),addressMatch=Math.max(0,...signals.addresses.map(a=>similarity(a,address))),cityMatch=signals.city?similarity(signals.city,city):0,country=String(p.countrycode||"").toLowerCase();return{name,address,city,lat:Number(c[1]),lng:Number(c[0]),score:nameMatch*300+addressMatch*250+cityMatch*110+(country==="pl"?45:0)+(polandPass?5:0),country,type:resultType(p),nameMatch,addressMatch}}
function strictEnough(item,signals,target){if(!Number.isFinite(item.lat)||!Number.isFinite(item.lng)||!compatible(item.type,target))return false;if(signals.city&&item.city&&similarity(signals.city,item.city)<.55)return false;if(target==="brand")return item.nameMatch>=.72&&(signals.addresses.length===0||item.addressMatch>=.48);if(target==="food")return item.nameMatch>=.58||(signals.addresses.length&&item.addressMatch>=.62);const threshold=target==="group"?.35:.48;return item.nameMatch>=threshold||(signals.addresses.length&&item.addressMatch>=.55)}

function candidateAddressParts(item){
  if(item._addressParts)return item._addressParts;
  return parseAddressParts(`${item.address||""}, ${item.city||""}`);
}
function componentMatch(expected,actual){
  if(!expected)return 1;
  if(!actual)return 0;
  return similarity(expected,actual);
}
function addressValidation(expected,item){
  const actual=candidateAddressParts(item);
  const street=componentMatch(expected.street,actual.street),city=componentMatch(expected.city,item.city||actual.city);
  const expectedHouse=normalizeHouse(expected.house),actualHouse=normalizeHouse(actual.house),house=expected.house?(expectedHouse===actualHouse||expectedHouse.split("/")[0]===actualHouse.split("/")[0]):1;
  const postcode=expected.postcode?norm(expected.postcode)===norm(actual.postcode):1;
  const hardFail=(expected.house&&!house)||(expected.postcode&&actual.postcode&&!postcode)||(expected.city&&item.city&&city<.55)||(expected.street&&actual.street&&street<.55);
  const score=(expected.street?street*.42:0)+(expected.house?(house?0.25:0):0)+(expected.postcode?(postcode?0.18:0):0)+(expected.city?city*.15:0);
  const max=(expected.street?.42:0)+(expected.house?.25:0)+(expected.postcode?.18:0)+(expected.city?.15:0);
  return{score:max?score/max:0,hardFail,actual};
}
export function photonAddressCandidate(feature,signals){
  const b=signals.business||{};
  if(!b.complete||!b.street||(!b.house&&!b.postcode))return null;
  const p=feature?.properties||{},coords=feature?.geometry?.coordinates||[];
  const lng=Number(coords[0]),lat=Number(coords[1]);
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
  const street=String(p.street||"").trim(),house=String(p.housenumber||"").trim(),postcode=String(p.postcode||"").trim(),city=String(p.city||p.town||p.village||"").trim();
  const expected={street:b.street||"",house:b.house||"",postcode:b.postcode||"",city:b.city||signals.city||""};
  const item={name:b.name||signals.names?.[0]||"Место",address:[[street,house].filter(Boolean).join(" "),[postcode,city].filter(Boolean).join(" ")].filter(Boolean).join(", "),city,lat,lng,country:String(p.countrycode||"").toLowerCase(),type:"address",_addressParts:{street,house,postcode,city}};
  const validation=addressValidation(expected,item);
  if(validation.hardFail||validation.score<.8)return null;
  return{...item,nameMatch:1,addressMatch:validation.score,score:1200+validation.score*100};
}
export function photonAddressQueries(signals){
  const b=signals.business||{};
  if(!b.complete||!b.street)return [];
  const baseHouse=normalizeHouse(b.house).split("/")[0];
  const baseAddress=[[b.street,baseHouse].filter(Boolean).join(" "),[b.postcode,b.city||signals.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return uniq([b.fullAddress,baseAddress,[[b.street,b.postcode].filter(Boolean).join(" "),b.city||signals.city].filter(Boolean).join(", "),[b.street,b.city||signals.city].filter(Boolean).join(", ")]).filter(Boolean).slice(0,4);
}
async function photonAddressFallback(signals){
  const queries=photonAddressQueries(signals);
  if(!queries.length)return null;
  const responses=await Promise.all(queries.map(query=>photon(query,polishContext(signals),2500).catch(()=>[])));
  return responses.flat().map(feature=>photonAddressCandidate(feature,signals)).filter(Boolean).sort((a,b)=>b.score-a.score)[0]||null;
}
function nameValidation(expected,item,target){
  const candidate=item.name||"";
  if(target==="brand"){
    const a=normalizeBusinessName(expected),b=normalizeBusinessName(candidate);
    return norm(a)===norm(b)||similarity(a,b)>=.9?1:0;
  }
  return nameStrength(expected,candidate,item.address||"");
}
function polishContext(signals){return /\b(?:polska|poland)\b/i.test(signals.raw||"")||/\b\d{2}-\d{3}\b/.test(signals.business?.postcode||"")||Boolean(signals.business?.city&&normalizeCity(signals.business.city))}
function candidateAllowed(item,signals,target){
  if(!Number.isFinite(item.lat)||!Number.isFinite(item.lng)||!compatible(item.type,target))return false;
  const b=signals.business||{},expectedName=b.name||signals.names[0]||"",expectedAddress={street:b.street||"",house:b.house||"",postcode:b.postcode||"",city:b.city||signals.city||""};
  const nm=nameValidation(expectedName,item,target),av=addressValidation(expectedAddress,item);
  if(av.hardFail)return false;
  if(polishContext(signals)&&item.country&&String(item.country).toLowerCase()!=="pl")return false;
  if(target==="brand")return nm===1&&(b.complete?av.score>=.68:true);
  if(["food","lodging","airport","service"].includes(target)){
    if(nm>=.66)return !b.complete||av.score>=.45;
    return b.complete&&av.score>=.88;
  }
  return nm>=.58;
}
async function addressFallback(signals,score=245){
  const expected=(signals.addresses||[]).slice(0,4).map(parseAddressParts)
    .filter(a=>a.street&&a.house)
  const results=await Promise.all(expected.map(a=>addressRecords(a.fullAddress,polishContext(signals))))
  for(let i=0;i<results.length;i++)for(const h of results[i]){
    const a=h.address||{},city=a.city||a.town||a.village||''
    if(!a.road||!a.house_number)continue
    const item={name:signals.names[0]||officialName(h)||"Место",address:officialAddress(h),city,
      lat:h.lat,lng:h.lon,score,country:a.country_code||"",type:"address",nameMatch:1}
    const check=addressValidation({...expected[i],city:expected[i].city||signals.city},item)
    if(!check.hardFail&&check.score>=.84)return {...item,addressMatch:check.score}
  }
  return null
}

async function validatedAddressFallback(signals,target){
  const b=signals.business||{},expected={street:b.street||"",house:b.house||"",postcode:b.postcode||"",city:b.city||signals.city||""};
  if(!expected.street&&!expected.postcode)return null;
  const queries=uniq([b.fullAddress,...signals.addresses,[[expected.street,expected.house].filter(Boolean).join(" "),[expected.postcode,expected.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")]).filter(Boolean);
  const candidates=[];
  for(const query of queries.slice(0,4))for(const poland of(polishContext(signals)?[true]:signals.city?[false]:[true,false])){
    const hits=await addressRecords(query,poland);
    for(const h of hits){
      const a=h.address||{},item={name:b.name||signals.names[0]||officialName(h)||"Место",address:officialAddress(h),city:a.city||a.town||a.village||a.municipality||"",lat:Number(h.lat),lng:Number(h.lon),country:a.country_code||"",type:"address",_addressParts:{street:a.road||a.pedestrian||a.square||a.neighbourhood||"",house:a.house_number||"",postcode:a.postcode||"",city:a.city||a.town||a.village||a.municipality||""}};
      const validation=addressValidation(expected,item);
      if(!validation.hardFail&&validation.score>=.84)candidates.push({...item,addressMatch:validation.score,nameMatch:1,score:900+validation.score*100});
    }
    if(candidates.length)break;
  }
  return candidates.sort((a,b)=>b.score-a.score)[0]||null;
}
export function exactBusinessAddress(item,signals){
  const b=signals.business,a=item._addressParts
  if(!b?.street||!b.house||!a?.street||!a.house||!item._sourceName)return false
  const key=s=>norm(s).replace(/ł/g,'l')
  return key(item._sourceName)===key(b.name)&&key(normalizeStreet(a.street))===key(normalizeStreet(b.street))&&
    normalizeHouse(a.house)===normalizeHouse(b.house)&&
    (!b.city||key(a.city||item.city)===key(b.city))&&(!b.postcode||a.postcode===b.postcode)&&
    Number.isFinite(item.lat)&&Number.isFinite(item.lng)&&(!polishContext(signals)||String(item.country).toLowerCase()==='pl')
}
export async function collectBusinessSources(jobs,signals){
  const safe=jobs.map(job=>job.catch(()=>[]))
  const complete=Promise.any(safe.map(job=>job.then(hits=>{
    if(!hits.some(hit=>exactBusinessAddress(hit,signals)))throw Error('Incomplete address')
    return hits
  }))).catch(()=>null)
  const all=Promise.all(safe).then(hits=>hits.flat())
  return Promise.race([complete.then(hits=>hits||all),all])
}
async function businessSearchSources(query,poland,signals){
  const maps=photon(query,poland,2500).then(hits=>hits.map(f=>{
    const p=f.properties||{},item=photonCandidate(f,signals,poland)
    return {...item,_sourceName:p.name,_addressParts:{street:p.street,house:p.housenumber,postcode:p.postcode,city:p.city||p.town||p.village}}
  }))
  return collectBusinessSources([maps],signals)
}
async function findBusinessCandidates(signals,target){
  const b=signals.business||{},name=b.name||signals.names[0]||"",scoped={...signals,names:uniq([name,...signals.names]),addresses:uniq([b.fullAddress,...signals.addresses]),city:b.city||signals.city};
  const queries=uniq([[name,b.fullAddress].filter(Boolean).join(", "),[name,b.city].filter(Boolean).join(", "),name]).filter(Boolean);
  const accepted=[],addressFallbackPromise=photonAddressFallback(scoped);
  for(const poland of(polishContext(scoped)?[true]:scoped.city?[false]:[true,false])){
    for(const query of queries){
      const hits=await businessSearchSources(query,poland,scoped);
      for(const item of hits)if(candidateAllowed(item,scoped,target)){
        const av=addressValidation({street:b.street||"",house:b.house||"",postcode:b.postcode||"",city:b.city||scoped.city||""},item),nm=nameValidation(name,item,target);
        item.nameMatch=nm;item.addressMatch=av.score;item.score=nm*520+av.score*420+(String(item.country||"").toLowerCase()==="pl"?35:0);
        accepted.push(item);
      }
      // An independently named, exact address cannot benefit from broader queries.
      if(accepted.some(item=>exactBusinessAddress(item,scoped)))
        return accepted.sort((a,b)=>b.score-a.score).slice(0,6)
    }
    if(accepted.length)break;
  }
  const photonAddress=await addressFallbackPromise;
  if(photonAddress)accepted.push(photonAddress);
  // A validated building is already available. Avoid another sequence of
  // geocoder requests unless the earlier searches found no usable address.
  const fallback=photonAddress?null:await validatedAddressFallback(scoped,target);
  if(fallback){fallback.name=name||fallback.name;fallback.type=`${target}-address`;accepted.push(fallback)}
  const unique=[...new Map(accepted.map(item=>[`${item.lat.toFixed(5)}|${item.lng.toFixed(5)}`,item])).values()].sort((a,b)=>b.score-a.score);
  return unique.slice(0,6);
}
import {matchPlaces,naturalType,naturalDescriptionMatches,preferExactNatural,dedupePlaces} from './placeMatch.js'
import {shortCodePoint,matchesLocationPostcode} from './locationCode.js'
import {listingFor,registryCandidate} from './addressRegistry.js'
import {warsawPlaces} from './warsaw.js'

export function primaryQuery(signals){
  const a=signals.printedAddress
  if(a?.street&&a.house){
    const street=a.street.replace(/^ul\.?\s+/i,'')
    return [street,a.house.split('/')[0],a.city||signals.city||a.postcode].filter(Boolean).join(" ")
  }
  const title=signals.names[0]||''
  return [title,signals.city&&!norm(title).includes(norm(signals.city))?signals.city:''].filter(Boolean).join(" ")
}

const polishSearch=s=>s.rule?.kind==='group'||Boolean(s.city&&normalizeCity(s.city))
export async function searchPrimary(signals){
  const q=primaryQuery(signals)
  return q?photon(q,Boolean(signals.city&&polishSearch(signals)),3500):[]
}
export function nextQueries(s){
  const a=s.printedAddress
  if(a?.house){
    const street=a.street.replace(/^ul\.?\s+/i,'')
    const variant=street.replace(/[ao]jsk(a|iej)$/i,'ańsk$1')
    return uniq([variant!==street?[variant,a.house,a.city].join(" "):"",[s.names[0],s.city].filter(Boolean).join(" ")])
  }
  if(s.rule?.kind==='group')return s.rule.names.slice(1)
  const core=s.business?.type==="service"&&s.city?s.names[0]?.split(s.city)[0]?.trim():""
  const alternate=/^(?:отель|готель)\s+(?:у|на)(?:\s|$)/iu.test(s.alternate||'')?'':s.alternate
  return uniq([alternate,core?.length>=4?core+' '+s.city:'',s.names[0]]).filter(q=>q!==primaryQuery(s))
}

export function mergeRieseSites(mapHits,wikiHits){
  const sites=new Map()
  for(const hit of [...mapHits,...wikiHits]){
    const key=norm(hit.name).replace(/ł/g,'l').match(/\b(osowka|wlodarz|rzeczka)\b/)?.[0]
    if(key&&!sites.has(key))sites.set(key,hit)
  }
  return [...sites.values()]
}
export async function collectRieseSites(maps,wikipedia){
  const jobs=[maps,wikipedia].map(job=>job.catch(()=>[]))
  const complete=Promise.any(jobs.map(job=>job.then(hits=>{
    const sites=mergeRieseSites(hits,[])
    if(sites.length<3)throw Error('Incomplete group')
    return sites
  }))).catch(()=>null)
  const combined=Promise.all(jobs).then(([mapHits,wikiHits])=>mergeRieseSites(mapHits,wikiHits))
  return Promise.race([complete.then(sites=>sites||combined),combined])
}
export async function searchNext(query,signals){return photon(query,polishSearch(signals||{}),3500)}

export async function searchAlternatives(signals,features,search=searchNext){
  const jobs=nextQueries(signals).map(query=>search(query,signals).catch(()=>[]))
  const matches=jobs.map(job=>job.then(found=>{
    const list=matchPlaces(signals,[...features,...found])
    if(!list.length||['building','street'].includes(list[0].evidence))throw Error('No venue match')
    return {features:[...features,...found],list}
  }))
  if(matches.length){
    const first=await Promise.any(matches).catch(()=>null)
    if(first)return first
  }
  const all=[...features,...(await Promise.all(jobs)).flat()]
  return {features:all,list:matchPlaces(signals,all)}
}

async function primaryWithRegistry(signals,registryJob,primary=searchPrimary(signals)){
  const a=signals.printedAddress
  if(!a?.house||!normalizeCity(a.city||signals.city)||!polishSearch(signals))return {features:await primary}
  const registry=registryJob||registryCandidate(signals,null,fetchJson).catch(()=>null)
  const first=await Promise.race([
    primary.then(features=>({features})),
    registry.then(building=>({building}))
  ])
  if(first.features){
    if(first.features.length)return first
    const building=await registry
    return building?{building}:first
  }
  if(!first.building)return {features:await primary}
  let timer
  const quick=await Promise.race([
    primary.then(features=>({features})),
    new Promise(resolve=>{timer=setTimeout(()=>resolve(null),200)})
  ])
  clearTimeout(timer)
  return quick||first
}

function hasPrintedCity(s){
  if(!s.city)return false
  if(s.printedTitle&&normalizeCity(s.printedTitle)===normalizeCity(s.city))return true
  const raw=s.raw||s.printedTitle||''
  return Boolean(s.printedAddress?.city||
    (' '+norm(raw)+' ').includes(' '+norm(s.city)+' ')||
    normalizeCity(raw)&&normalizeCity(raw)===normalizeCity(s.city))
}

async function findCandidatesInternal(signals){
  LAST_SEARCH_TRACE.length=0;
  let initialPrimary
  // OCR fallback can identify a known entity without selecting a title.
  // Route it through the bounded targeted search instead of generic queries.
  if(!signals.printedTitle&&signals.rule?.names?.length)
    signals={...signals,printedTitle:signals.rule.names[0],printedAddress:null,
      addresses:[],city:signals.rule.city||signals.city||''}
  if(signals.printedTitle&&!signals.printedAddress){
    const listing=listingFor(signals)
    if(listing&&(!listing.verifiedPlace||hasPrintedCity(signals))){
      const verified=await registryCandidate(signals,listing,fetchJson).catch(()=>null)
      if(verified){
        if(listing.verifiedPlace&&listing.point)return [{...verified,verifiedPlace:true}]
        const mapped=await warsawPlaces({...signals,city:signals.city||verified.city},verified).catch(()=>[])
        return mapped.length?mapped:[{...verified,...(listing.verifiedPlace?{verifiedPlace:true}:{})}]
      }
    }
    // Show exact local branches immediately; the city must be present in the OCR signals.
    if(signals.city&&signals.business?.type==='brand'){
      const local=await warsawPlaces(signals).catch(()=>[])
      if(local.length)return local
    }
  }
  if(!signals.printedTitle&&signals.printedAddress?.house){
    const a=signals.printedAddress,query=a.fullAddress
    if(!a.street||!query)return []
    const expected={...signals,business:{...a,complete:true}}
    const map=photon(query,polishContext(expected),2500).then(features=>
      features.map(f=>photonAddressCandidate(f,expected)).find(Boolean))
    const registry=polishSearch(signals)?registryCandidate(signals,null,fetchJson):Promise.resolve(null)
    const found=await Promise.any([map,registry].map(job=>job.then(hit=>{
      if(!hit)throw Error('No matching address')
      return hit
    }))).catch(()=>null)
    return found?[{...found,name:query,evidence:'building'}]:[]
  }
  if(signals.printedTitle&&!signals.coords){
    if(!signals.printedAddress?.house&&!signals.locationCode&&signals.city){
      const landmark=listingFor(signals)
      if(landmark?.verifiedPlace&&landmark.point&&hasPrintedCity(signals)){
        const hit=await registryCandidate(signals,landmark,fetchJson)
        if(hit)return [{...hit,verifiedPlace:true}]
      }
    }
    // A strong local name-and-address match needs no remote geocoder.
    if(signals.printedAddress?.house){
      let timer
      const local=await Promise.race([
        warsawPlaces(signals,undefined,true).catch(()=>[]),
        new Promise(resolve=>{timer=setTimeout(()=>resolve([]),100)})
      ])
      clearTimeout(timer)
      if(local.length)return local
      const listing=listingFor(signals)
      if(listing){
        // A stored, verified venue point needs no remote geocoder.
        if(!listing.point)initialPrimary=searchPrimary(signals)
        const verified=await registryCandidate(signals,listing,fetchJson).catch(()=>null)
        if(verified){
          if(listing.verifiedPlace&&listing.point)return [{...verified,verifiedPlace:true}]
          const mapped=await warsawPlaces(signals,verified).catch(()=>[])
          return mapped.length?mapped:[verified]
        }
      }
    }
    const indexed=((signals.business||signals.rule?.kind==='landmark')&&!signals.printedAddress?.house
      ||Boolean(signals.printedTitle&&signals.city))
      ?searchOsmIndex(signals,fetchJson).catch(()=>[]):null
    const landmarkWiki=(signals.rule?.kind==='landmark'||!signals.rule&&naturalType(signals.printedTitle))&&!signals.printedAddress?.house
      ?wikiLandmarkCandidates(signals):null
    const lodgingLookup=!signals.printedAddress?.house&&signals.business?.type==='lodging'
      ?wikiLodging(signals):null
    const venueWiki=signals.city&&!signals.printedAddress?.house&&['food','lodging'].includes(signals.business?.type)
      ?wikidataCandidates(signals).catch(()=>[]):null
    if(signals.rule?.kind==='group'&&signals.rule.names[0]==='Projekt Riese Góry Sowie'){
      const documented=documentedRieseSites()
      if(documented.length>=3)return documented
      const maps=Promise.all([searchPrimary(signals),...nextQueries(signals).map(q=>searchNext(q,signals))])
        .then(responses=>matchPlaces(signals,responses.flat()))
      const wikipedia=wikiRiese(signals.rule.names.slice(1))
      return collectRieseSites(maps,wikipedia)
    }
    const foreignPrintedAddress=Boolean(signals.printedAddress?.house&&!polishSearch(signals))
    const wikiName=!signals.printedAddress?.house&&!signals.business&&/^zamek\s/iu.test(signals.printedTitle)
      ?wikiExactLandmark(signals):null
    const foreignNext=foreignPrintedAddress?Promise.all(nextQueries(signals).map(query=>searchNext(query,signals))):null
    const foreignAddressLookup=foreignPrintedAddress
      ?addressRecords([signals.printedTitle,signals.city].filter(Boolean).join(' '),false,2500):null
    const foreignBuildingLookup=foreignPrintedAddress
      ?photon(signals.printedAddress.fullAddress,false,2500).then(features=>features.map(feature=>photonAddressCandidate(feature,{
        ...signals,business:{...signals.printedAddress,name:signals.printedTitle,complete:true}
      })).find(Boolean)):null
    const registryJob=signals.business?.type==='service'&&signals.printedAddress?.house&&polishSearch(signals)
      ?registryCandidate(signals,null,fetchJson).catch(()=>null):null
    // Start the existing name alternative while the address lookup is pending.
    const earlyQuery=registryJob?nextQueries(signals).at(-1):null
    const earlySearch=earlyQuery?searchNext(earlyQuery,signals).catch(()=>[]):null
    const primaryJob=primaryWithRegistry(signals,registryJob,initialPrimary)
    if(signals.business?.type==='service'&&signals.printedAddress?.house&&indexed){
      const nearby=await indexed
      if(nearby.length){
        let timer
        const quick=await Promise.race([primaryJob,
          new Promise(resolve=>{timer=setTimeout(()=>resolve(null),150)})])
        clearTimeout(timer)
        if(!quick){
          const building=await registryJob
          if(building){
            const local=await warsawPlaces(signals,building).catch(()=>[])
            return local.length?local:[building]
          }
          return nearby
        }
        if(!quick.building&&!quick.features.length)return nearby
      }
    }
    // Exact-name sources can finish while the primary geocoder is still waiting.
    const fastSources=[indexed,landmarkWiki,lodgingLookup,wikiName].filter(Boolean)
    const fastPlaces=!signals.printedAddress?.house&&fastSources.length
      ?Promise.any(fastSources.map(job=>job.then(value=>{
        const places=Array.isArray(value)?value:value?[value]:[]
        if(!places.length)throw Error('No matching place')
        return places
      }))).catch(()=>null):null
    let primary
    if(fastPlaces){
      const first=await Promise.race([
        primaryJob.then(value=>({primary:value})),fastPlaces.then(places=>({places}))
      ])
      if(first.places?.length){
        let timer
        const quick=await Promise.race([primaryJob,
          new Promise(resolve=>{timer=setTimeout(()=>resolve(null),150)})])
        clearTimeout(timer)
        if(!quick)return first.places
        if(!quick.building&&!matchPlaces(signals,quick.features).length)return first.places
        primary=quick
      }else primary=first.primary||await primaryJob
    }else primary=await primaryJob
    if(primary.building){
      const local=await warsawPlaces(signals,primary.building).catch(()=>[])
      if(local.length)return local
      if(indexed){
        let timer
        const named=await Promise.race([indexed,new Promise(resolve=>{timer=setTimeout(()=>resolve([]),150)})])
        clearTimeout(timer)
        const nearby=named.filter(c=>c.evidence==='named-address'&&
          Math.hypot((c.lat-primary.building.lat)*111000,
            (c.lng-primary.building.lng)*111000*Math.cos(primary.building.lat*Math.PI/180))<75)
        if(nearby.length)return nearby
      }
      return [primary.building]
    }
    const features=[...primary.features]
    let list=matchPlaces(signals,features)
    if(list.length&&!['building','street'].includes(list[0].evidence))return list
    if(venueWiki){
      const venues=await venueWiki
      if(venues.length)return venues
    }
    // An exact Wikipedia landmark need not wait for a slow OSM index.
    if(wikiName&&indexed){
      const first=await Promise.any([wikiName.then(hit=>hit?[hit]:null),indexed].map(job=>
        job.then(hits=>{if(!hits?.length)throw Error('No match');return hits})
      )).catch(()=>null)
      if(first)return first
    }
    if(indexed){
      const places=await indexed
      if(places.length)return places
    }
    if(landmarkWiki){
      const places=await landmarkWiki
      if(places.length)return places
    }
    const local=foreignPrintedAddress?[]:await warsawPlaces(signals,list[0]?.evidence==='building'?list[0]:undefined).catch(()=>[])
    if(local.length)return local
    const listing=listingFor(signals)
    // Overlap registry lookup with the existing second search. Never delay a
    // successful primary match or replace a named venue with a house.
    const fallback=(list.length&&list[0].evidence!=='street')||foreignPrintedAddress?null:registryCandidate(signals,listing,fetchJson)
    if(foreignNext){
      features.push(...(await foreignNext).flat())
      list=matchPlaces(signals,features)
    }else{
      const alternatives=await searchAlternatives(signals,features,
        (query,s)=>query===earlyQuery?earlySearch:searchNext(query,s))
      features.splice(0,features.length,...alternatives.features)
      list=alternatives.list
    }
    if(listing&&list[0]?.evidence==='building'){
      const {street,house,city,source}=listing
      return list.map(c=>c.evidence==='building'?{...c,evidence:'listing',source,
        address:street+' '+house+', '+[listing.postcode,city].filter(Boolean).join(' ')}:c)
    }
    if(list.length&&list[0].evidence!=='street')return list
    if(foreignAddressLookup){
      const expected=signals.printedAddress,requested=norm(signals.printedTitle),city=norm(expected.city||signals.city)
      const found=(await foreignAddressLookup).filter(item=>{
        const a=item.address||{},actualCity=norm(a.city||a.town||a.village||'')
        const sameCity=actualCity===city||city==='minsk'&&['мінск','минск'].includes(actualCity)
        return norm(officialName(item))===requested&&sameCity
          &&normalizeHouse(a.house_number)===normalizeHouse(expected.house)
          &&(!expected.postcode||!a.postcode||expected.postcode===a.postcode)
          &&(similarity(expected.street,a.road||a.pedestrian||a.square)>=.55
            ||signals.business?.type!=='brand'&&/[а-яіїєў]/iu.test(a.road||'')&&/[a-z]/i.test(expected.street))
      })
      if(found.length)return found.slice(0,6).map(item=>({
        name:officialName(item),address:officialAddress(item),city:item.address.city||item.address.town||item.address.village,
        lat:Number(item.lat),lng:Number(item.lon),country:item.address.country_code||'',
        type:item.type,evidence:'named-address',sourceId:item.osm_type+item.osm_id
      }))
    }
    if(foreignBuildingLookup){
      const building=await foreignBuildingLookup
      if(building)return [{...building,evidence:'building'}]
    }
    if(signals.city&&!signals.printedAddress?.house){
      const foodLookup=signals.business?.type==='food'
        ?addressRecords(primaryQuery(signals),false,2500):null
      const world=polishSearch(signals)
        ?matchPlaces(signals,await photon(primaryQuery(signals),false,3500)):[]
      if(world.length)return world
      if(foodLookup){
        const found=await foodLookup
        const requested=norm(signals.names[0])
        const city=norm(signals.city)
        const sameCity=value=>norm(value)===city||city==='minsk'&&['мінск','минск'].includes(norm(value))
        const restaurants=found.filter(item=>norm(item.name||item.namedetails?.name)===requested
          &&sameCity(item.address?.city||item.address?.town)
          &&['restaurant','cafe','fast_food','bar','pub'].includes(item.type))
        if(restaurants.length)return restaurants.slice(0,6).map(item=>({
          name:item.name||item.namedetails?.name,address:officialAddress(item),
          city:item.address?.city||item.address?.town,lat:Number(item.lat),lng:Number(item.lon),
          country:item.address?.country_code||'',type:item.type,evidence:'name',sourceId:item.osm_type+item.osm_id
        }))
      }
    }
    if(/^(?:las|puszcza|forest|лес|ліс)\s/iu.test(signals.printedTitle)){
      const results=await addressRecords([signals.printedTitle,signals.city].filter(Boolean).join(' '),false)
      const target=norm(signals.printedTitle)
      const forest=results.filter(item=>['forest','nature_reserve','wood'].includes(item.type)
        &&norm(item.name||item.namedetails?.name)===target
        &&(!signals.city||norm(item.address?.city||'')===norm(signals.city)))
      if(forest.length)return forest.slice(0,3).map(item=>({
        name:item.name||item.namedetails?.name,address:item.display_name,city:item.address?.city||'',
        lat:Number(item.lat),lng:Number(item.lon),country:item.address?.country_code||'',
        type:item.type,evidence:'name',sourceId:item.osm_type+item.osm_id
      }))
    }
    const addressHit=await fallback
    if(addressHit)return [addressHit]
    if(signals.printedAddress?.house)return []
    let globalFeatures=null
    if(!signals.city&&!signals.rule){
      // The primary search already used the worldwide index without a city.
      globalFeatures=primary.features
      const matches=matchPlaces(signals,globalFeatures)
      if(matches.length)return matches
    }
    const exact=await wikiName
    if(exact)return [exact]
    const named=await osmName(signals,globalFeatures)
    if(named)return [named]
    const lodging=await lodgingLookup
    if(lodging)return [lodging]
    // The old generic fallback repeats these searches across many languages
    // and can take tens of seconds after the targeted sources have failed.
    if(!signals.rule||['group','landmark','lodging'].includes(signals.rule.kind))return []
  }
  if(signals.coords){const r=await reverse(signals.coords.lat,signals.coords.lng).catch(()=>({address:"",city:signals.city}));return[{name:signals.names[0]||"Место",address:r.address,city:r.city,lat:signals.coords.lat,lng:signals.coords.lng,score:999,country:"",type:"coordinates",nameMatch:1,addressMatch:1}]}
  const target=signals.business?.type||kind(signals.names[0]||"",signals.rule),names=rankSearchNames(signals,target==="group"?7:5),business=["brand","food","lodging","airport","service"].includes(target);
  if(business)return findBusinessCandidates({...signals,names},target);
  const topScore=titleScore(names[0]||"",signals.city),primaryNames=signals.rule?.names?.length?names.slice(0,2):names.slice(0,2).filter((name,index)=>index===0||titleScore(name,signals.city)>=topScore-10),primarySignals={...signals,names:primaryNames};
  const businessAddress=null;
  const queries=uniq(names.flatMap(name=>[[name,signals.city].filter(Boolean).join(", "),signals.addresses[0]?[name,signals.addresses[0]].join(", "):"",name])).filter(Boolean);
  let items=[];
  for(const poland of [true,false]){const responses=await Promise.all(queries.slice(0,10).map(query=>photon(query,poland))),batch=responses.flat().map(feature=>photonCandidate(feature,primarySignals,poland)).filter(item=>strictEnough(item,primarySignals,target));items.push(...batch);if(batch.some(item=>item.score>=190))break}
  // Landmark branch intentionally unchanged.
  if(target==="landmark"||target==="group")for(const lang of ["pl","en","ru"]){const pages=(await Promise.all(names.slice(0,5).map(name=>wiki(name,lang)))).flat();for(const page of pages){if(!naturalDescriptionMatches(signals.printedTitle,page.description))continue;const label=`${page.title} ${page.description||""}`,nameMatch=Math.max(...primarySignals.names.map(name=>nameStrength(name,page.title,label)),0);if(nameMatch>=(target==="group"?.36:.56))items.push({name:page.title,address:page.description||"",city:signals.city,lat:page.coordinates[0].lat,lng:page.coordinates[0].lon,score:nameMatch*290+65,country:"",type:"landmark",nameMatch,addressMatch:0})}}
  if(!items.some(item=>item.score>=175)&&!business)for(const poland of [true,false]){for(const query of queries.slice(0,6)){for(const h of await addressRecords(query,poland)){const a=h.address||{},name=officialName(h)||names[0],address=officialAddress(h),city=a.city||a.town||a.village||a.municipality||"",nameMatch=Math.max(...primarySignals.names.map(value=>nameStrength(value,name,address)),0),addressMatch=Math.max(0,...signals.addresses.map(value=>similarity(value,address))),candidate={name,address,city,lat:Number(h.lat),lng:Number(h.lon),score:nameMatch*300+addressMatch*250+(String(a.country_code||"").toLowerCase()==="pl"?45:0),country:a.country_code||"",type:h.type||h.class||"",nameMatch,addressMatch};if(strictEnough(candidate,primarySignals,target))items.push(candidate)}}if(items.some(item=>item.score>=175))break}
  if(businessAddress)items.unshift(businessAddress);else{const fallback=await addressFallback({...signals,names});if(fallback)items.push(fallback)}
  return [...new Map(items.map(item=>[`${item.lat.toFixed(5)}|${item.lng.toFixed(5)}`,item])).values()].sort((a,b)=>b.score-a.score).slice(0,target==="group"?8:6);
}

// Wikidata is a last resort for named landmarks and venues. Never infer a
// branch from a brand alone or accept a conflicting printed house number.
export async function wikidataCandidates(signals,request=fetchJson){
  const title=signals.printedTitle
  if(!title||signals.rule?.kind==='group'||signals.business?.type==='brand')return []
  const searchTitle=signals.rule?.kind==='landmark' ? signals.rule.names?.[0]||title : title
  const language=/[іїєґ]/iu.test(searchTitle)?'uk':/\p{Script=Cyrillic}/u.test(searchTitle)?'ru'
    :polishSearch(signals)||/[ąćęłńśźż]/iu.test(searchTitle)?'pl':'en'
  const api=params=>'https://www.wikidata.org/w/api.php?'+new URLSearchParams({
    format:'json',origin:'*',...params})
  const search=await request(api({action:'wbsearchentities',search:searchTitle,language,limit:'5',type:'item'}),1500)
  const ids=(search?.search||[]).map(hit=>hit.id).filter(id=>/^Q\d+$/.test(id)).slice(0,5)
  if(!ids.length)return []
  const data=await request(api({action:'wbgetentities',ids:ids.join('|'),
    props:'labels|aliases|descriptions|claims',languages:'pl|en|ru|uk|de|fr|es|it|be'}),1500)
  const fold=s=>norm(s).replace(/ł/g,'l')
  const expected=uniq([title,...(signals.rule?.names||[])]).map(fold)
  const results=[]
  for(const id of ids){
    const entity=data?.entities?.[id]
    if(!entity)continue
    const labels=Object.values(entity.labels||{}).map(v=>v.value)
    const aliases=Object.values(entity.aliases||{}).flat().map(v=>v.value)
    if(![...labels,...aliases].some(label=>expected.includes(fold(label))))continue
    const claims=property=>(entity.claims?.[property]||[]).filter(c=>c.rank!=='deprecated')
      .sort((a,b)=>(b.rank==='preferred')-(a.rank==='preferred'))
      .map(c=>c.mainsnak?.datavalue?.value).filter(Boolean)
    const point=claims('P625').find(p=>p.globe==='http://www.wikidata.org/entity/Q2'
      &&(!Number.isFinite(p.precision)||p.precision<=.01)
      &&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90
      &&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180)
    if(!point)continue
    const addresses=claims('P6375').map(v=>v.text).filter(Boolean)
    const description=Object.values(entity.descriptions||{}).map(v=>v.value).join(' ')
    const city=signals.printedAddress?.city||signals.city||''
    if(city&&!fold([...addresses,description,...labels].join(' ')).includes(fold(city)))continue
    const printed=signals.printedAddress
    if(printed?.house){
      const verified=addresses.some(address=>{
        const parts=parseAddressParts(address)
        const check=addressValidation(printed,{city:parts.city,_addressParts:parts})
        return parts.street&&parts.house&&!check.hardFail&&check.score>=.84
      })
      if(!verified)continue
    }
    results.push({name:labels.find(label=>fold(label)===fold(title))||title,address:addresses[0]||'',city,
      lat:point.latitude,lng:point.longitude,evidence:'wikidata',
      matchedTitle:title,source:'https://www.wikidata.org/wiki/'+id,credit:'Wikidata (CC0)'})
  }
  return results.map(result=>({...result,unique:results.length===1}))
}

export async function findCandidates(signals){
  let places=dedupePlaces(await findCandidatesInternal(signals))
  if(!places.length&&signals.printedTitle)
    places=await wikidataCandidates(signals).catch(()=>[])
  if(!naturalType(signals.printedTitle)||!signals.locationCode)return places
  const words=norm(signals.printedTitle).split(' ').slice(0,2).join(' ')
  return places.map(place=>{
    if(place.evidence!=='name'||!norm(place.name).startsWith(words))return place
    if(!matchesLocationPostcode(signals.locationPostcode,place.address))return place
    const point=shortCodePoint(signals.locationCode,place.lat,place.lng)
    // The short code identifies the cell. A nearby reverse-geocoded village
    // is not the lake's address.
    const printedArea=[signals.locationPostcode,signals.city].filter(Boolean).join(' ')
    return point?{...place,...point,address:printedArea||'',
      city:signals.city||place.city,coordinateCode:signals.locationCode}:place
  })
}
