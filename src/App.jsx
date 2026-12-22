import React, { useEffect, useMemo, useRef, useState } from "react";
import { createWorker } from "./ocrWorker.js";
import { MapContainer, Marker, TileLayer, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { extractSignals, findCandidates, getSearchTrace, reverse } from "./placeSearch";
import { mergeOCRSignals } from "./ocrSignals";
import {createReader} from "./reader.js";
import {validCoordinates,canAutoSave,routeDestination,safeSourceUrl} from "./placeMatch.js";
import {hashScreenshot,savedForScreenshot} from "./screenshotCache.js";
import {createPlaceStorage} from "./placeStorage.js";
import {foodCategory} from "./region.js";
import {parsePlacesImport,validateStoredPlaces} from "./importPlaces.js";
import {checkImageSize,checkBitmapSize} from "./imageLimits.js";
import { MapPin, Plus, Sun, Moon, Navigation, LocateFixed, Map as MapIcon, Bookmark, ChevronRight, X, Upload, Copy, Trash2, LoaderCircle, Save, Search, Utensils, Download, FileUp, Check, Camera } from "lucide-react";

const gradient="linear-gradient(120deg,#6336df 0%,#9d48e8 50%,#3478ed 100%)";
const placeStorage=createPlaceStorage(globalThis.indexedDB,globalThis.localStorage)
function downloadPlaces(value,name){
 const blob=new Blob([JSON.stringify({places:value},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a")
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const center=[52.2297,21.0122];
function SourceCredit({place,color}){
 const url=safeSourceUrl(place.source);
 if(!place.credit)return null;
 return url?<a href={url} target="_blank" rel="noopener noreferrer" style={{color}}>{place.credit} · {new URL(url).hostname}</a>:<small style={{color}}>{place.credit}</small>;
}
const seed=[
 {id:1,name:"Łazienki Królewskie",address:"Agrykola 1, Warszawa",status:"want",isFood:false,note:"",city:"Warszawa",lat:52.2152,lng:21.0351},
 {id:2,name:"Muzeum Neonów",address:"Mińska 25, Warszawa",status:"visited",isFood:false,note:"",city:"Warszawa",lat:52.2501,lng:21.0547},
];
async function imageVariants(file,max=1800){
 const bitmap=await createImageBitmap(file),scale=Math.min(2,max/bitmap.width),canvas=document.createElement("canvas");
 canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
 const context=canvas.getContext("2d");context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const enhanced=document.createElement("canvas");enhanced.width=canvas.width;enhanced.height=canvas.height;
 const enhancedContext=enhanced.getContext("2d");enhancedContext.filter="grayscale(1) contrast(1.4)";enhancedContext.drawImage(canvas,0,0);
 const fallback=document.createElement("canvas");fallback.width=canvas.width;fallback.height=canvas.height;
 const fallbackContext=fallback.getContext("2d");fallbackContext.filter="grayscale(1) contrast(2.1) brightness(1.08)";fallbackContext.drawImage(canvas,0,0);
 const toBlob=source=>new Promise(resolve=>source.toBlob(resolve,"image/jpeg",.94));
 return{standard:[await toBlob(canvas),await toBlob(enhanced)]};
}
function preview(b){const s=Math.min(1,480/b.width),c=document.createElement("canvas");c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext("2d").drawImage(b,0,0,c.width,c.height);return c.toDataURL("image/jpeg",.58)}

function tsvAwareOCRText(data){
 const fallback=String(data?.text||"").trim(),tsv=String(data?.tsv||"");
 if(!tsv)return fallback;
 const words=[];
 for(const row of tsv.split(/\r?\n/).slice(1)){
  const p=row.split("\t");if(p.length<12||p[0]!=="5"||!p[11]?.trim())continue;
  words.push({key:p.slice(1,5).join(":"),x:Number(p[6]),y:Number(p[7]),w:Number(p[8]),h:Number(p[9]),confidence:Number(p[10]),text:p[11].trim()});
 }
 const groups=new Map();for(const word of words)groups.set(word.key,[...(groups.get(word.key)||[]),word]);
 const lines=[...groups.values()].map(items=>{items.sort((a,b)=>a.x-b.x);return{text:items.map(x=>x.text).join(" ").replace(/\s+/g," ").trim(),x:Math.min(...items.map(x=>x.x)),y:Math.min(...items.map(x=>x.y)),h:Math.max(...items.map(x=>x.h)),confidence:items.reduce((s,x)=>s+Math.max(0,x.confidence),0)/items.length}}).sort((a,b)=>a.y-b.y||a.x-b.x);
 const noise=/(отправить|избранное|изменить|удалить|ещ[её]|подписа|публикац|подписчик|подписки|отзывы|фото|о месте|обзор|информац|проложить|маршрут|сохранить|поделиться|показать перевод|недавно просмотр|похожие места|гостиницы поблизости|музеи поблизости|закрыто|откроется|сообщение|контакты|booking|реклама|followers|following|wolt\.com|полезные советы|\bмин\b|\bчас\b|дня назад)/i;
 const type=/(hotel|отель|гостиниц|villa|willa|marina|muzeum|museum|zamek|skit|projekt|rezerwat|reserve|park|lotnisko|airport|ko[śs]ci[oó][łl]|кост[её]л|farma|alpaki|kajaki|kebab|cafe|restaur|bistro|aldi|lidl|rollza)/i;
 const date=/(^|\s)(?:\d{1,2}[:.]\d{2}|\d{1,2}\s+(?:октября|ноября|июня|мая)|20\d{2}\s*г|\d+[,.]\d\s*[★*])/i;
 const postcode=/\b\d{2}-\d{3}\b/;
 const normalize=value=>String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\p{L}\d]+/gu," ").trim();
 const clean=value=>String(value||"").replace(/^[^\p{L}\d]+/u,"").replace(/\s+[•*;>]+\s*.*$/,"").replace(/^\p{Lu}\s+(?=\p{Lu}\p{Ll})/u,"").trim();
 const variants=[];
 for(let i=0;i<lines.length;i++){
  variants.push({text:lines[i].text,line:lines[i]});let merged=lines[i].text,conf=[lines[i].confidence];
  for(let j=i+1;j<Math.min(i+3,lines.length);j++){
   const prev=lines[j-1],next=lines[j];if(next.y-(prev.y+prev.h)<=0||next.y-(prev.y+prev.h)>=55||Math.abs(next.x-lines[i].x)>=180)break;
   merged+=` ${next.text}`;conf.push(next.confidence);variants.push({text:merged,line:{...lines[i],h:Math.max(lines[i].h,next.h),confidence:conf.reduce((s,x)=>s+x,0)/conf.length}});
  }
 }
 const candidates=[];
 for(const variant of variants){
  const source=clean(variant.text),extras=[];
  const typed=source.match(new RegExp(`${type.source}\\b.*`,"i"));if(typed)extras.push(typed[0]);
  const afterTo=source.match(/\bto\s+([A-Z][\w-]{2,}(?:\s+[A-Z][\w-]{2,}){0,3})/);if(afterTo)extras.push(afterTo[1]);
  for(let value of [source,...extras]){
   value=value.replace(/\s+[\d()★*]+(?:\s+\w{0,2})?$/,"").replace(/^[\s–—•|-]+|[\s–—•|-]+$/g,"").trim();
   if(value.length<3||value.length>100||noise.test(value)||date.test(value)||postcode.test(value))continue;
   const letters=[...value].filter(c=>/\p{L}/u.test(c)).length,digits=[...value].filter(c=>/\d/.test(c)).length,parts=value.split(/\s+/);if(letters<3||digits>letters)continue;
   const capitals=parts.filter(w=>/^\p{Lu}/u.test(w)&&/\p{L}/u.test(w)).length;
   let score=variant.line.confidence*.45+Math.min(variant.line.h,70)*.5+(type.test(value)?95:0)+Math.min(35,capitals*10)-(parts.length>8?45:0);
   candidates.push({value,normalized:normalize(value),score});
  }
 }
 for(const a of candidates)for(const b of candidates)if(a!==b&&a.normalized.length>=4&&(a.normalized.includes(b.normalized)||b.normalized.includes(a.normalized)))a.score+=22;
 const names=[],nameSeen=new Set();for(const item of candidates.sort((a,b)=>b.score-a.score)){if(!nameSeen.has(item.normalized)){nameSeen.add(item.normalized);names.push(item.value)}if(names.length>=8)break}
 const addresses=[];
 for(let index=0;index<lines.length;index++){
  const line=clean(lines[index].text),pc=line.match(postcode);if(!pc)continue;
  const before=line.slice(0,pc.index).replace(/\b(?:Polska|Poland)\b/ig," ").trim(),after=line.slice(pc.index+pc[0].length).trim(),parts=before.split(",").map(x=>x.trim()).filter(Boolean);
  let street=[...parts].reverse().find(x=>/\d/.test(x))||before;street=street.replace(/^.*?(?=(?:ul\.?|aleja|al\.?|plac|\p{Lu}[\p{L}.-]+)\s+\d)/u,"").trim();
  let city=after.split(/\s+/)[0]||"";const partIndex=parts.indexOf(street);if(partIndex>=0&&partIndex+1<parts.length)city=parts[partIndex+1];
  if(!city&&lines[index+1]&&/^\p{Lu}[\p{L} -]{2,40}$/u.test(clean(lines[index+1].text)))city=clean(lines[index+1].text);
  if(/\b\d+[A-Za-z]?(?:[/-][A-Za-z0-9]+)?\b/.test(street)&&!date.test(street))addresses.push(`${street}, ${pc[0]} ${city}`.trim());
 }
 const allLines=[];for(const line of lines){const value=clean(line.text);if(value&&!allLines.some(x=>normalize(x)===normalize(value)))allLines.push(value)}
 return [...names,...addresses,...allLines].join("\n")||fallback;
}

function pinIcon(status,isFood){const color=isFood?"#f28c28":status==="visited"?"#139c7d":"#4778ee";return L.divIcon({className:"",html:`<div style="width:29px;height:29px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:3px solid white;box-shadow:0 5px 13px #0005"><i style="display:block;width:8px;height:8px;border-radius:50%;background:white;margin:7px"></i></div>`,iconSize:[29,39],iconAnchor:[15,37]})}
function clusterIcon(n){return L.divIcon({className:"",html:`<div style="width:42px;height:42px;display:grid;place-items:center;border-radius:50%;background:${gradient};color:white;font:700 14px system-ui;border:3px solid white">${n}</div>`,iconSize:[42,42],iconAnchor:[21,21]})}
function Fly({place}){const m=useMap();useEffect(()=>{if(place?.lat)m.flyTo([place.lat,place.lng],16)},[place,m]);return null}
function Markers({places,onSelect}){const m=useMap(),[z,setZ]=useState(m.getZoom());useEffect(()=>{const f=()=>setZ(m.getZoom());m.on("zoomend",f);return()=>m.off("zoomend",f)},[m]);const gs=useMemo(()=>{const cell=z<10?.45:z<12?.13:z<14?.035:.006,map=new Map();places.forEach(p=>{const k=`${Math.round(p.lat/cell)}:${Math.round(p.lng/cell)}`;const group=map.get(k);if(group)group.push(p);else map.set(k,[p])});return[...map.values()].map(a=>({a,lat:a.reduce((s,p)=>s+p.lat,0)/a.length,lng:a.reduce((s,p)=>s+p.lng,0)/a.length}))},[places,z]);return gs.map(g=>g.a.length===1?<Marker key={g.a[0].id} position={[g.lat,g.lng]} icon={pinIcon(g.a[0].status,g.a[0].isFood)} eventHandlers={{click:()=>onSelect(g.a[0])}}/>:<Marker key={`${g.lat}-${g.lng}`} position={[g.lat,g.lng]} icon={clusterIcon(g.a.length)} eventHandlers={{click:()=>m.flyTo([g.lat,g.lng],Math.min(18,z+2))}}/>)}
function LongPress({onLongPress}){const m=useMap(),cb=useRef(onLongPress);useEffect(()=>{cb.current=onLongPress},[onLongPress]);useMapEvents({contextmenu:e=>cb.current(e.latlng)});useEffect(()=>{const el=m.getContainer();let t,start;const stop=()=>{clearTimeout(t);t=null};const down=e=>{if(e.touches.length!==1||e.target.closest(".leaflet-marker-icon,.leaflet-control,button,input,textarea"))return;const q=e.touches[0];start={x:q.clientX,y:q.clientY};t=setTimeout(()=>{const r=el.getBoundingClientRect();cb.current(m.containerPointToLatLng(L.point(start.x-r.left,start.y-r.top)));stop()},700)};const move=e=>{if(!t||!e.touches[0])return;const q=e.touches[0];if(Math.hypot(q.clientX-start.x,q.clientY-start.y)>12)stop()};el.addEventListener("touchstart",down,{capture:true,passive:true});el.addEventListener("touchmove",move,{capture:true,passive:true});el.addEventListener("touchend",stop,true);return()=>{stop();el.removeEventListener("touchstart",down,true);el.removeEventListener("touchmove",move,true);el.removeEventListener("touchend",stop,true)}},[m]);return null}

export default function App(){
 const [dark,setDark]=useState(false),[tab,setTab]=useState("map"),[places,setPlaces]=useState(seed),[selected,setSelected]=useState(null),[editOpen,setEditOpen]=useState(false),[addOpen,setAddOpen]=useState(false),[manualOpen,setManualOpen]=useState(false),[candidateOpen,setCandidateOpen]=useState(false),[processing,setProcessing]=useState(false),[stage,setStage]=useState(""),[progress,setProgress]=useState(0),[error,setError]=useState(""),[candidates,setCandidates]=useState([]),[pending,setPending]=useState(null),[searchText,setSearchText]=useState(""),[statusFilter,setStatusFilter]=useState("all"),[foodOnly,setFoodOnly]=useState(false),[edit,setEdit]=useState({}),[manual,setManual]=useState({name:"",address:"",note:"",status:"want",isFood:false,lat:0,lng:0});
 const fileRef=useRef(),cameraRef=useRef(),importRef=useRef(),mapRef=useRef();
 const readerRef=useRef(null);
 const ocrCache=useRef(new Map());
 const [importError,setImportError]=useState("")
 const [hasRecovery,setHasRecovery]=useState(false)
 const [storageState,setStorageState]=useState('loading'),[storageError,setStorageError]=useState('')
 useEffect(()=>{
  let active=true
  placeStorage.load().then(async saved=>{
   const cleaned=saved===null?null:validateStoredPlaces(saved)
   if(saved?.some((p,i)=>(p.screenshot||'')!==cleaned[i].screenshot||(p.source||'')!==cleaned[i].source))
     await placeStorage.recovery(saved)
   const recovery=await placeStorage.recovery()
   if(!active)return
   setHasRecovery(recovery!==null)
   if(cleaned!==null)setPlaces(cleaned)
   setStorageState('ready')
  }).catch(()=>{
   if(active){setStorageState('failed');setStorageError('Хранилище недоступно. Экспортируйте места перед закрытием страницы.')}
  })
  return ()=>{active=false}
 },[])
 useEffect(()=>{
  if(storageState!=='ready')return
  let active=true
  placeStorage.save(places).then(()=>{if(active)setStorageError('')}).catch(()=>{
   if(active)setStorageError('Не удалось сохранить места. Экспортируйте их перед закрытием страницы.')
  })
  return ()=>{active=false}
 },[places,storageState])
 const openAdd=()=>{if(!readerRef.current)readerRef.current=createReader(createWorker);readerRef.current.warm();setAddOpen(true)};
 useEffect(()=>()=>{readerRef.current?.close();readerRef.current=null},[]);
 const filtered=useMemo(()=>places.filter(p=>(statusFilter==="all"||p.status===statusFilter)&&(!foodOnly||p.isFood)&&`${p.name} ${p.address} ${p.note}`.toLowerCase().includes(searchText.toLowerCase())),[places,statusFilter,foodOnly,searchText]);
 const pal=dark?{app:"#090b16",chrome:"#111421",panel:"#151927",glass:"#151927f5",text:"#f7f8ff",muted:"#aab0c2",line:"#ffffff1a",soft:"#ffffff12"}:{app:"#eef1f7",chrome:"#fff",panel:"#fff",glass:"#fffffff5",text:"#182033",muted:"#667085",line:"#252f481c",soft:"#f2f4f8"};
 const closeAll=()=>{setEditOpen(false);setAddOpen(false);setManualOpen(false);setCandidateOpen(false)},switchTab=t=>{closeAll();setSelected(null);setTab(t)},openEdit=p=>{setSelected(p);setEdit({...p});setEditOpen(true)},saveEdit=()=>{setPlaces(a=>a.map(p=>p.id===selected.id?{...p,...edit}:p));setSelected({...selected,...edit});setEditOpen(false)},del=id=>{setPlaces(a=>a.filter(p=>p.id!==id));if(selected?.id===id)setSelected(null)};
 const saveCandidate=(c,details)=>{const p={id:Date.now(),name:c.name,address:c.address,city:c.city,note:"",status:details.status||"want",isFood:details.isFood||foodCategory(c.type),lat:c.lat,lng:c.lng,screenshot:details.screenshot,screenshotHash:details.screenshotHash,credit:c.credit||"",source:c.source||"",coordinateCode:c.coordinateCode||"",evidence:c.evidence};setPlaces(a=>[...a,p]);setSelected(p);setCandidateOpen(false);setAddOpen(false);setTab("map")};
 const choose=c=>saveCandidate(c,pending);
 const processImage=async e=>{
  const file=e.target.files?.[0];if(!file)return;
  const started=performance.now();setProcessing(true);setError("");setProgress(0);setStage("Считываю скриншот");
  try{
   if(file.size>25*1024*1024||!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type))throw Error("Выберите изображение JPEG, PNG или WebP до 25 МБ")
   const screenshotHash=await hashScreenshot(file)
   const saved=savedForScreenshot(places,screenshotHash)
   if(saved){
    const {screenshot,...record}=saved
    if(import.meta.env.DEV){
    window.__followScopeLastRun={fileName:file.name,status:"found",cached:true,candidates:[record],
     searchQueries:[],ocrElapsedMs:0,elapsedMs:Math.round(performance.now()-started)}
    document.documentElement.setAttribute("data-follow-scope-trace",JSON.stringify(window.__followScopeLastRun))}
    setSelected(saved);setTab("map");setAddOpen(false);return
   }
   const previous=screenshotHash&&ocrCache.current.get(screenshotHash)
   if(!previous){
    if(!readerRef.current)readerRef.current=createReader(createWorker)
    readerRef.current.warm()
   }
   await checkImageSize(file)
   const bitmap=await createImageBitmap(file)
   try{checkBitmapSize(bitmap.width,bitmap.height)}catch(error){bitmap.close();throw error}
   if(bitmap.width*bitmap.height>24_000_000){bitmap.close();throw Error("Изображение слишком большое")}
   let pv,quick
    try{
      pv=preview(bitmap)
      if(!previous)quick=await readerRef.current.read(bitmap,setProgress).catch(()=>null)
    }finally{bitmap.close()}
   const runs=previous?.runs||[]
   let sig=previous?.sig||quick?.sig
   if(!previous){
   if(sig){
    runs.push({signals:sig,text:sig.raw,quality:null})
   }else{
   const images=await imageVariants(file);let passIndex=0,totalPasses=2;
   const worker=await createWorker(["eng","pol","rus","ukr"],undefined,{logger:m=>m.status==="recognizing text"&&setProgress(Math.min(99,Math.round(((passIndex+(m.progress||0))/totalPasses)*100)))});

   try{
    for(let i=0;i<images.standard.length;i++){
     passIndex=i;
     const result=await worker.recognize(images.standard[i],{}, {text:true,tsv:true}),text=tsvAwareOCRText(result.data),signals=extractSignals(text),addressEvidence=signals.business?.complete?40:signals.addresses.some(a=>/\d/.test(a))?24:0,quality=(Number(result.data.confidence)||0)*.35+Math.min(signals.names.length,4)*7+addressEvidence+(signals.rule?12:0);
     runs.push({signals,text,quality});
    }
    sig=mergeOCRSignals(runs);

   }finally{await worker.terminate()}
   }
   if(screenshotHash&&sig&&(sig.names?.length||sig.addresses?.length||sig.coords)){
    if(ocrCache.current.size>=8)ocrCache.current.delete(ocrCache.current.keys().next().value)
    ocrCache.current.set(screenshotHash,{sig,runs})
   }
   }
   if(import.meta.env.DEV)window.__followScopeLastRun={fileName:file.name,ocrCached:!!previous,ocrRuns:runs.map(({signals,text,quality})=>({signals,text,quality})),signals:sig,status:"searching",searchQueries:[],ocrTiming:quick?{workerLoadMs:quick.workerLoadMs,prepMs:quick.prepMs,firstMs:quick.firstMs,retryMs:quick.retryMs,totalMs:quick.ms,passes:quick.passes}:null,ocrElapsedMs:Math.round(performance.now()-started),elapsedMs:Math.round(performance.now()-started)};
   if(import.meta.env.DEV)document.documentElement.setAttribute("data-follow-scope-trace",JSON.stringify(window.__followScopeLastRun));
   if(!sig||(!sig.names.length&&!sig.addresses.length&&!sig.coords))throw Error("Не удалось распознать название, адрес или координаты");
   setStage("Ищу найденное место");setProgress(90);
   const list=(await findCandidates(sig)).filter(c=>validCoordinates(c.lat,c.lng));
   if(import.meta.env.DEV)window.__followScopeLastRun={...window.__followScopeLastRun,searchQueries:getSearchTrace(),candidates:list,status:list.length?"found":"not-found",elapsedMs:Math.round(performance.now()-started)};
   if(import.meta.env.DEV)document.documentElement.setAttribute("data-follow-scope-trace",JSON.stringify(window.__followScopeLastRun));
   if(!list.length)throw Error("По распознанному названию и адресу место не найдено");
   setProgress(100);
   const details={screenshot:pv,screenshotHash,isFood:sig.isFood,status:"want"}
   if(list.length===1&&canAutoSave(list[0],sig)){saveCandidate(list[0],details);return}
   setPending(details);setCandidates(list);setCandidateOpen(true);setAddOpen(false);
  }catch(x){if(import.meta.env.DEV&&window.__followScopeLastRun)window.__followScopeLastRun={...window.__followScopeLastRun,status:"error",error:x.message,elapsedMs:Math.round(performance.now()-started)};setError(x.message||"Ошибка распознавания")}
  finally{setProcessing(false);e.target.value=""}
 };
 const longPress=async ll=>{setManual({name:"",address:"",note:"",status:"want",isFood:false,lat:ll.lat,lng:ll.lng});setManualOpen(true);try{const r=await reverse(ll.lat,ll.lng);setManual(m=>({...m,address:r.address,city:r.city}))}catch{}},saveManual=()=>{if(!manual.name.trim())return;const p={...manual,id:Date.now()};setPlaces(a=>[...a,p]);setSelected(p);setManualOpen(false)},locate=()=>navigator.geolocation?.getCurrentPosition(({coords})=>{setSelected(null);mapRef.current?.flyTo([coords.latitude,coords.longitude],16)});
 const route=()=>selected&&window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(routeDestination(selected))}`,"_blank","noopener,noreferrer"),exportData=()=>{const b=new Blob([JSON.stringify({places},null,2)],{type:"application/json"}),u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="places.json";a.click();URL.revokeObjectURL(u)},importData=async e=>{const file=e.target.files?.[0];if(!file)return;setImportError("");try{if(file.size>50*1024*1024)throw Error();const imported=parsePlacesImport(await file.text());if(!places.length||window.confirm("Импорт заменит все текущие места. Продолжить?"))setPlaces(imported)}catch{setImportError("Файл мест повреждён или имеет недопустимый формат.")}e.target.value=""};
 const Chip=({on,click,children})=><button onClick={click} className="h-9 whitespace-nowrap rounded-xl px-3 text-sm font-semibold" style={on?{background:gradient,color:"white"}:{background:pal.soft,color:pal.muted}}>{children}</button>,hidden=editOpen||addOpen||manualOpen||candidateOpen;
 if(storageState==='loading')return <p>Загружаю сохранённые места…</p>
 if(storageState==='failed')return <p role="alert">{storageError} Исходные данные не изменены. Перезагрузите страницу для повторной попытки.</p>
 return <div className="h-[100dvh] w-full overflow-hidden" style={{background:pal.app,color:pal.text,fontFamily:"Inter,system-ui,sans-serif"}}><div className={`mx-auto grid h-full max-w-6xl overflow-hidden ${hidden?"grid-rows-[60px_minmax(0,1fr)]":"grid-rows-[60px_minmax(0,1fr)_64px]"}`}>
 {hasRecovery&&<p className="absolute left-2 right-2 top-16 z-[1000] rounded bg-amber-100 p-3 text-amber-950">Старая копия сохранена для восстановления. <button onClick={async()=>{try{downloadPlaces(await placeStorage.recovery(),"places-recovery.json")}catch{setImportError("Не удалось открыть резервную копию")}}}>Скачать копию</button> <button onClick={()=>setHasRecovery(false)}>Скрыть</button></p>}
 {importError&&<p role="alert" className="absolute left-2 right-2 top-16 z-[1000] rounded bg-red-100 p-3 text-red-900">{importError} <button onClick={()=>setImportError("")}>Закрыть</button></p>}{storageError&&<p role="alert" className="absolute left-2 right-2 top-16 z-[1000] rounded bg-red-100 p-3 text-red-900">{storageError}</p>}
 <header className="flex items-center justify-between px-3" style={{background:pal.chrome,borderBottom:`1px solid ${pal.line}`}}><div className="flex items-center gap-2"><MapPin className="text-violet-600"/><h1 className="text-xl font-bold">MyPins</h1></div><div className="flex gap-2"><input ref={importRef} type="file" accept=".json" className="hidden" onChange={importData}/><IconButton click={()=>importRef.current?.click()} pal={pal}><FileUp/></IconButton><IconButton click={exportData} pal={pal}><Download/></IconButton><IconButton click={()=>setDark(!dark)} pal={pal}>{dark?<Sun/>:<Moon/>}</IconButton><button onClick={openAdd} className="grid h-10 w-10 place-items-center rounded-xl text-white" style={{background:gradient}}><Plus/></button></div></header>
 <main className="relative min-h-0 overflow-hidden">{tab==="map"?<div className="relative h-full"><MapContainer ref={mapRef} center={center} zoom={12} zoomControl={false} className="h-full"><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.de/{z}/{x}/{y}.png"/><ZoomControl position="bottomright"/><Markers places={filtered} onSelect={setSelected}/><Fly place={selected}/><LongPress onLongPress={longPress}/></MapContainer><div className="absolute left-3 right-16 top-3 z-[700] flex gap-2 overflow-auto rounded-xl p-2" style={{background:pal.glass}}><Chip on={statusFilter==="all"} click={()=>setStatusFilter("all")}>Все</Chip><Chip on={statusFilter==="want"} click={()=>setStatusFilter("want")}>Хочу</Chip><Chip on={statusFilter==="visited"} click={()=>setStatusFilter("visited")}>Была</Chip><Chip on={foodOnly} click={()=>setFoodOnly(!foodOnly)}>Еда</Chip></div><button onClick={locate} className="absolute right-3 top-3 z-[750] grid h-11 w-11 place-items-center rounded-xl" style={{background:pal.glass}}><LocateFixed/></button>{selected&&<section className="absolute inset-x-3 bottom-3 z-[750] rounded-2xl p-4 sm:left-4 sm:right-auto sm:w-[390px]" style={{background:pal.glass}}><div className="flex justify-between"><b>{selected.status==="visited"?"Была":"Хочу"}</b><div><button onClick={()=>openEdit(selected)} className="text-violet-600">Подробнее <ChevronRight className="inline"/></button><button onClick={()=>setSelected(null)}><X/></button></div></div><h2 className="mt-3 text-xl font-bold">{selected.name}</h2><p style={{color:pal.muted}}>{selected.address}</p><SourceCredit place={selected} color={pal.muted}/><Primary click={route}><Navigation/>Маршрут</Primary></section>}</div>:<div className="h-full overflow-y-auto p-4"><h2 className="text-2xl font-bold">Места</h2><div className="mt-3 flex rounded-xl px-3" style={{background:pal.panel}}><Search/><input className="h-11 w-full bg-transparent px-2 outline-none" value={searchText} onChange={e=>setSearchText(e.target.value)}/></div><div className="mt-3 flex gap-2 overflow-auto"><Chip on={statusFilter==="all"} click={()=>setStatusFilter("all")}>Все</Chip><Chip on={statusFilter==="want"} click={()=>setStatusFilter("want")}>Хочу</Chip><Chip on={statusFilter==="visited"} click={()=>setStatusFilter("visited")}>Была</Chip><Chip on={foodOnly} click={()=>setFoodOnly(!foodOnly)}>Еда</Chip></div><div className="mt-4 grid gap-3 sm:grid-cols-2">{filtered.map(p=><div key={p.id} className="flex gap-3 rounded-2xl p-4" style={{background:pal.panel}}><button className="flex flex-1 gap-3 text-left" onClick={()=>openEdit(p)}>{p.screenshot?<img src={p.screenshot} className="h-16 w-16 rounded-xl object-cover"/>:<MapPin style={{color:p.isFood?"#f28c28":p.status==="visited"?"#139c7d":"#4778ee"}}/>}<span><b>{p.name}</b><p className="text-sm" style={{color:pal.muted}}>{p.address}</p></span></button><button onClick={()=>del(p.id)} className="text-red-500"><Trash2/></button></div>)}</div></div>}</main>
 {!hidden&&<nav className="z-[5000] grid grid-cols-2 gap-2 p-2" style={{background:pal.chrome}}><button onPointerUp={()=>switchTab("map")} className="h-12 rounded-xl font-semibold" style={tab==="map"?{background:gradient,color:"white"}:{color:pal.muted}}><MapIcon className="mr-2 inline"/>Карта</button><button onPointerUp={()=>switchTab("places")} className="h-12 rounded-xl font-semibold" style={tab==="places"?{background:gradient,color:"white"}:{color:pal.muted}}><Bookmark className="mr-2 inline"/>Места</button></nav>}</div>
 {editOpen&&selected&&<Modal pal={pal} close={()=>setEditOpen(false)} title="Редактировать место"><PlaceForm data={edit} setData={setEdit} pal={pal}/><div className="mt-3 flex justify-between rounded-xl p-3" style={{background:pal.soft}}><span>{Number(selected.lat).toFixed(6)}, {Number(selected.lng).toFixed(6)}</span><button onClick={()=>navigator.clipboard?.writeText(`${selected.lat}, ${selected.lng}`)}><Copy/></button></div><Primary click={saveEdit}><Save/>Сохранить</Primary></Modal>}
 {manualOpen&&<Modal pal={pal} close={()=>setManualOpen(false)} title="Новое место"><PlaceForm data={manual} setData={setManual} pal={pal}/><div className="mb-3 rounded-xl p-3" style={{background:pal.soft}}>Координаты: {manual.lat.toFixed(6)}, {manual.lng.toFixed(6)}</div><Primary click={saveManual}>Сохранить место</Primary></Modal>}
 {addOpen&&<Modal pal={pal} close={()=>!processing&&setAddOpen(false)} title="Добавить место"><input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={processImage}/><input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={processImage}/>{processing?<div className="grid h-44 place-items-center rounded-xl" style={{background:pal.soft}}><div className="text-center"><LoaderCircle className="mx-auto animate-spin"/><b>{stage}</b><p>{progress}%</p></div></div>:<div className="grid grid-cols-2 gap-3"><BigButton click={()=>fileRef.current?.click()} pal={pal}><Upload/>Выбрать скриншот</BigButton><BigButton click={()=>cameraRef.current?.click()} pal={pal}><Camera/>Сделать фото</BigButton></div>}<p className="mt-3 text-xs" style={{color:pal.muted}}>Скриншот обрабатывается в браузере. Для поиска места название и адрес могут передаваться картографическим сервисам.</p>{error&&<p className="mt-3 rounded-xl bg-red-50 p-3 text-red-600">{error}</p>}</Modal>}
 {candidateOpen&&<Modal pal={pal} close={()=>setCandidateOpen(false)} title="Выберите найденное место"><p className="mb-3 text-sm" style={{color:pal.muted}}>Варианты по данным карты.</p><div className="grid gap-2">{candidates.map((c,i)=><button key={`${c.lat}-${c.lng}`} onClick={()=>choose(c)} className="rounded-xl p-3 text-left" style={{background:i===0?"#ede9fe":pal.soft,border:i===0?"2px solid #7c3aed":"1px solid transparent"}}><div className="flex justify-between"><b>{c.name}</b>{i===0&&<Check/>}</div><p className="text-sm" style={{color:pal.muted}}>{c.address}</p><small>{{"named-building":"Название и дом совпали. Помещение не подтверждено.",overture:"По данным Overture Maps","unit-conflict":"Метка у дома со снимка. Номер в Overture Maps отличается.",listing:"Адрес из справочника. Метка у дома, вход не проверен.",building:"Найден только дом. Заведение не подтверждено.",street:"Номер дома не подтверждён.",group:"Один из объектов комплекса",nearby:"Возможное совпадение по ориентиру","corrected-building":"Улица уточнена по карте. Найден дом, заведение не подтверждено.",corrected:"Название улицы уточнено по карте"}[c.evidence]}</small>{c.coordinateCode&&<small className="block">Координаты по коду на снимке: {c.coordinateCode}</small> }{c.credit&&<small className="block" style={{color:pal.muted}}>{c.credit}</small>}</button>)}</div></Modal>}
 </div>
}
function IconButton({click,pal,children}){return <button onClick={click} className="grid h-10 w-10 place-items-center rounded-xl" style={{background:pal.soft}}>{React.cloneElement(children,{size:18})}</button>}
function BigButton({click,pal,children}){return <button onClick={click} className="flex h-40 flex-col items-center justify-center gap-3 rounded-xl font-semibold" style={{background:pal.soft}}>{children}</button>}
function Modal({pal,close,title,children}){return <div className="fixed inset-0 z-[6000] grid place-items-end bg-black/60 sm:place-items-center" onMouseDown={close}><div className="max-h-[100dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-3xl" style={{background:pal.panel}} onMouseDown={e=>e.stopPropagation()}><div className="mb-4 flex justify-between"><h3 className="text-xl font-bold">{title}</h3><button onClick={close}><X/></button></div>{children}</div></div>}
function Primary({click,children}){return <button onClick={click} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold text-white" style={{background:gradient}}>{children}</button>}
function PlaceForm({data,setData,pal}){return <div className="grid gap-3"><label><b>Название</b><input value={data.name||""} onChange={e=>setData({...data,name:e.target.value})} className="mt-2 h-11 w-full rounded-xl px-3" style={{background:pal.soft}}/></label><label><b>Адрес</b><input value={data.address||""} onChange={e=>setData({...data,address:e.target.value})} className="mt-2 h-11 w-full rounded-xl px-3" style={{background:pal.soft}}/></label><div><b>Метка</b><button onClick={()=>setData({...data,isFood:!data.isFood})} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl" style={data.isFood?{background:"#f28c28",color:"white"}:{background:pal.soft}}><Utensils/>Еда</button></div><div><b>Статус</b><div className="mt-2 grid grid-cols-2 gap-2"><button onClick={()=>setData({...data,status:"want"})} className="h-11 rounded-xl" style={data.status!=="visited"?{background:gradient,color:"white"}:{background:pal.soft}}>Хочу</button><button onClick={()=>setData({...data,status:"visited"})} className="h-11 rounded-xl" style={data.status==="visited"?{background:gradient,color:"white"}:{background:pal.soft}}>Была</button></div></div><label><b>Заметка</b><textarea value={data.note||""} onChange={e=>setData({...data,note:e.target.value})} className="mt-2 min-h-24 w-full rounded-xl p-3" style={{background:pal.soft}}/></label></div>}
