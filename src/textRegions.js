import {checkImageSize,checkBitmapSize} from './imageLimits.js'

// Estimate rows of printed text before OCR. Coordinates refer to the bitmap,
// never a device model, a file name or a specific app version.
export function scanText({width:w,height:h,data},sensitive=false) {
  const size=w*h, gray=new Uint8Array(size), integral=new Uint32Array((w+1)*(h+1))
  const step=w+1, radius=Math.max(4,Math.round(w*.016))
  for(let y=0,i=0;y<h;y++){
    let sum=0
    for(let x=0;x<w;x++,i++){
      const p=4*i
      gray[i]=(data[p]*77+data[p+1]*150+data[p+2]*29)>>8
      sum+=gray[i]
      integral[(y+1)*step+x+1]=integral[y*step+x+1]+sum
    }
  }
  const mask=new Uint8Array(size)
  for(let y=0,i=0;y<h;y++){
    const t=Math.max(0,y-radius),b=Math.min(h,y+radius+1)
    for(let x=0;x<w;x++,i++){
      const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1)
      const avg=(integral[b*step+r]-integral[b*step+l]-integral[t*step+r]+integral[t*step+l])/((r-l)*(b-t))
      const v=gray[i]
      if(avg-v>(sensitive?24:44) && avg>105)mask[i]=1
      else if(v-avg>(sensitive?28:47) && avg<155)mask[i]=2
    }
  }
  const minH=Math.max(4,Math.round(w/95)),maxH=Math.ceil(w*.095)
  const stack=new Int32Array(size), glyphs=[]
  for(let i=0;i<size;i++){
    const ink=mask[i]
    if(!ink)continue
    let l=w,r=0,t=h,b=0,count=0,n=1
    stack[0]=i;mask[i]=0
    while(n){
      const k=stack[--n],x=k%w,y=(k/w)|0
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);count++
      if(x>0 && mask[k-1]===ink){stack[n++]=k-1;mask[k-1]=0}
      if(x<w-1 && mask[k+1]===ink){stack[n++]=k+1;mask[k+1]=0}
      if(k>=w && mask[k-w]===ink){stack[n++]=k-w;mask[k-w]=0}
      if(k<size-w && mask[k+w]===ink){stack[n++]=k+w;mask[k+w]=0}
    }
    const height=b-t+1,width=r-l+1
    if(height>=minH && height<=maxH && width<height*3.2 &&
      count>=height && count<height*width*.96+3 && t>h*.028 && b<h*.977)
      glyphs.push({l,r,t,b,height,ink,mid:(b+t)/2})
  }
  glyphs.sort((a,b)=>a.l-b.l)
  const chains=[]
  for(const g of glyphs){
    let best,score=Infinity
    for(const c of chains){
      const gap=g.l-c.r
      if(c.ink!==g.ink || gap>Math.min(c.avg*1.65,g.height*1.9) || gap<-1 || g.height>c.avg*2 || g.height<c.avg*.43)continue
      const d=Math.abs(g.mid-c.mid)
      if(d>Math.max(c.avg,g.height)*.42)continue
      const s=d*3+gap+Math.abs(g.height-c.avg)*.3
      if(s<score){score=s;best=c}
    }
    if(!best){chains.push({...g,n:1,avg:g.height});continue}
    const n=++best.n
    best.r=g.r;best.t=Math.min(best.t,g.t);best.b=Math.max(best.b,g.b)
    best.mid+=(g.mid-best.mid)/n
    best.avg+=(g.height-best.avg)/n
  }
  const rows=chains.filter(c=>c.n>=3 && c.r-c.l>Math.max(w*.07,c.avg*1.65) && c.b-c.t<c.avg*2)
    .map(c=>{
      const space=Math.max(1,Math.round(c.avg*.33))
      let bg=0,rough=0,count=0
      for(const y of [c.t-space,c.b+space]){
        if(y<0||y>=h)continue
        for(let x=c.l;x<=c.r;x++){
          const v=gray[y*w+x];bg+=v;count++
          if(x>c.l && Math.abs(v-gray[y*w+x-1])>25)rough++
        }
      }
      return {...c,bg:Math.round(bg/Math.max(1,count)),noise:rough/Math.max(1,count)}
    }).filter(c=>(c.ink===1?c.bg>128:c.bg<140) && (c.noise<(sensitive?.25:.16) || c.n>=9))
    .sort((a,b)=>a.t-b.t||a.l-b.l)
  return rows
}

// Keep adjacent parts of a printed line together, including slanted type in
// photos of a screen. Split controls separated by a large amount of space.
export function selectLines(bitmap) {
  const {width:w,height:h}=bitmap
  const rows=scanText(bitmap),lines=[]
  for(const g of rows){
    const line=lines.find(c=>c.ink===g.ink && Math.abs(c.mid-g.mid)<Math.max(c.avg,g.avg)*.94 &&
      g.l-c.r<Math.max(c.avg*4,w*.055) && c.l-g.r<Math.max(c.avg*4,w*.055))
    if(!line){lines.push({...g});continue}
    line.t=Math.min(g.t,line.t);line.b=Math.max(g.b,line.b)
    line.l=Math.min(g.l,line.l);line.r=Math.max(g.r,line.r)
    line.avg=(line.avg*line.n+g.avg*g.n)/(line.n+g.n)
    line.n+=g.n;line.mid=(line.t+line.b)/2
  }
  const choices=lines.filter(c=>c.mid>h*.09 && c.mid<h*.951 && c.l<w*.72)
  for(const [i,c] of choices.entries()){
    const prev=choices[i-1],next=choices[i+1]
    const near=other=>other && other.ink===c.ink && Math.abs(other.mid-c.mid)<Math.max(c.avg,other.avg)*3.7
    const isolated=!near(next)||!near(prev)
    const large=c.avg>w*.024 && c.l<w*.32
    const aligned=near(prev)&&Math.abs(c.l-prev.l)<w*.04&&prev.avg>w*.028
    const inset=c.l>w*.13 && c.l<w*.39 && (c.n>8 || c.mid>h*.68)
    const overlay=c.ink===2 && c.mid>h*.16 && c.mid<h*.78
    const groupEnd=!near(next)||c.ink!==next.ink
    const lastPair=near(next)&&(!choices[i+2]||choices[i+2].mid-next.mid>next.avg*4)
    c.priority=(large?8:0)+(aligned?5:0)+(inset?3:0)+(overlay?4:0)+(lastPair?3:0)
      +(isolated?2:0)+(groupEnd?1:0)+Math.min(4,c.n/6)+(c.mid>h*.68&&inset?4:0)
      -(c.r-c.l<w*.13 && !large && !aligned && !inset?3:0)-(c.noise>.12?2:0)
    c.large=large
  }
  return choices.sort((a,b)=>b.priority-a.priority).slice(0,9).sort((a,b)=>a.t-b.t)
}

// Small, low-contrast postcodes near a recognized location code can be missed
// by the normal text selection. Inspect only the surrounding map card.
export function locationCodeRows(page,line){
  const size=Math.max(5,line.avg),x=Math.max(0,Math.floor(line.l-12*size))
  const y=Math.max(0,Math.floor(line.t-16*size))
  const width=Math.min(page.width-x,Math.ceil(28*size)),height=Math.min(page.height-y,Math.ceil(13*size))
  if(width<8||height<8)return []
  const pixels=page.getContext('2d',{willReadFrequently:true}).getImageData(x,y,width,height)
  return scanText(pixels,true).filter(c=>c.n>=3&&c.r-c.l>c.avg*2&&c.r-c.l<c.avg*15)
    .sort((a,b)=>b.t-a.t).slice(0,5).map(c=>({...c,l:c.l+x,r:c.r+x,t:c.t+y,b:c.b+y,mid:c.mid+y}))
}

export async function preparePage(file){
  const borrowed=typeof ImageBitmap!=='undefined'&&file instanceof ImageBitmap
  if(!borrowed)await checkImageSize(file)
  const image=borrowed?file:await createImageBitmap(file)
  try{
    checkBitmapSize(image.width,image.height)
    const scale=Math.min(1,1000/image.width,2200/image.height)
    const page=document.createElement('canvas')
    page.width=Math.max(1,Math.round(image.width*scale))
    page.height=Math.max(1,Math.round(image.height*scale))
    const ctx=page.getContext('2d',{willReadFrequently:true})
    ctx.fillStyle='white';ctx.fillRect(0,0,page.width,page.height)
    ctx.drawImage(image,0,0,page.width,page.height)
    const pixels=ctx.getImageData(0,0,page.width,page.height)
    return {page,lines:selectLines(pixels)}
  }finally{if(!borrowed)image.close()}
}

// Place the chosen rows on a white page with padding. The y ranges allow
// mapping each TSV word back to its original line after recognition.
export function makeSheet(page,lines,enhanced=false,targetSize=enhanced?23:16){
  const pad=14
  let height=pad,width=1
  const slots=lines.map(c=>{
    const shortInset=c.l>page.width*.16 && c.r-c.l<page.width*.19
    const dx=Math.round(page.width*(c.large?.026:shortInset?.10:c.ink===2&&c.noise<.025?.14:.064))
    const dy=Math.max(1,Math.round(c.avg*(c.ink===2?.27:.49)))
    const left=Math.max(0,c.l-dx),right=Math.min(page.width,c.r+Math.round(page.width*(c.large?.046:.18))+1)
    const top=Math.max(0,c.t-dy),bottom=Math.min(page.height,c.b+dy+1)
    const scale=Math.min(6,1400/(right-left),targetSize/c.avg)
    const sw=right-left,sh=bottom-top
    const dw=Math.round(sw*scale),dh=Math.round(sh*scale)
    const y=height
    height+=dh+pad
    width=Math.max(width,dw+2*pad)
    return {left,top,sw,sh,dw,dh,y,c}
  })
  const sheet=document.createElement('canvas')
  sheet.width=width;sheet.height=height
  const ctx=sheet.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,width,height)
  ctx.imageSmoothingQuality='high'
  for(const s of slots){
    const {c}=s, bg=c.ink===2?255-c.bg:c.bg
    const contrast=enhanced?1.27:1.55
    const bias=Math.max(1,210/Math.max(100,bg))
    ctx.filter=c.ink===2&&c.noise>.035?'grayscale(1) brightness(.74) contrast(4) invert(1)':
      (c.ink===2?'invert(1) ':'')+'grayscale(1) brightness('+bias+') contrast('+contrast+')'
    ctx.drawImage(page,s.left,s.top,s.sw,s.sh,pad,s.y,s.dw,s.dh)
  }
  return {sheet,slots}
}

export function decodeSheet(data,slots){
  const lines=slots.map(({c})=>({...c,words:[]}))
  for(const row of String(data.tsv||'').split('\n')){
    const p=row.split('\t')
    if(p[0]!=='5'||!p[11]?.trim())continue
    const center=Number(p[7])+Number(p[9])/2
    const i=slots.findIndex(s=>center>=s.y && center<s.y+s.dh)
    if(i>=0)lines[i].words.push({x:Number(p[6]),confidence:Number(p[10]),text:p[11].trim()})
  }
  return lines.map(({words,...line})=>({...line,text:words.sort((a,b)=>a.x-b.x).map(w=>w.text).join(' '),
    confidence:Math.round(words.reduce((sum,w)=>sum+w.confidence,0)/Math.max(1,words.length))}))
}
