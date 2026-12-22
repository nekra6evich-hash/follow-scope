// Inspect common image headers before allocating a decoded bitmap.
export async function checkImageSize(file) {
  if(file.size>25*1024*1024)throw Error('Изображение слишком большое для обработки')
  const b=new Uint8Array(await file.slice(0,1024*1024).arrayBuffer())
  if(inspectImageHeader(b))return
  // HEIF/AVIF use ispe boxes for dimensions. Reject files without readable
  // dimensions before asking the browser to decode them.
  const v=new DataView(b.buffer),tag=i=>String.fromCharCode(...b.slice(i,i+4))
  if(b.length<16||tag(4)!=='ftyp'||
      !['heic','heix','hevc','hevx','mif1','msf1','avif','avis','heim','heis'].includes(tag(8)))
    throw Error('Не удалось проверить формат изображения')
  let found=false
  for(let i=12;i+16<=b.length;i++){
    if(b[i]!==0x69||tag(i)!=='ispe')continue
    const size=v.getUint32(i-4)
    if(size<20||i-4+size>b.length)continue
    checkBitmapSize(v.getUint32(i+8),v.getUint32(i+12))
    found=true
  }
  if(!found)throw Error('Не удалось проверить размер изображения')
}

function inspectImageHeader(b,expected) {
  const v=new DataView(b.buffer), n=b.length
  let width,height
  if(n>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(12)===0x49484452) {
    if(expected&&expected!=='png')throw Error('Неверный формат изображения')
    width=v.getUint32(16);height=v.getUint32(20)
  } else if(n>=4&&b[0]===0xff&&b[1]===0xd8) {
    if(expected&&expected!=='jpeg')throw Error('Неверный формат изображения')
    let i=2
    while(i+3<n) {
      if(b[i++]!==0xff)break
      while(i<n&&b[i]===0xff)i++
      const marker=b[i++]
      if(marker===0xda||marker===0xd9||i+1>=n)break
      const size=v.getUint16(i)
      if(size<2||i+size>n)break
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&size>=7) {
        height=v.getUint16(i+3);width=v.getUint16(i+5);break
      }
      i+=size
    }
    if(!width)throw Error('Не удалось проверить размер JPEG')
  } else if(n>=30&&v.getUint32(0)===0x52494646&&v.getUint32(8)===0x57454250) {
    if(expected&&expected!=='webp')throw Error('Неверный формат изображения')
    const tag=String.fromCharCode(...b.slice(12,16))
    if(tag==='VP8X') {
      width=1+b[24]+(b[25]<<8)+(b[26]<<16);height=1+b[27]+(b[28]<<8)+(b[29]<<16)
    } else if(tag==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a) {
      width=v.getUint16(26,true)&0x3fff;height=v.getUint16(28,true)&0x3fff
    } else if(tag==='VP8L'&&b[20]===0x2f) {
      const bits=v.getUint32(21,true)
      width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1
    }
    if(!width)throw Error('Не удалось проверить размер WebP')
  }
  if(expected&&width===undefined)throw Error('Не удалось проверить изображение')
  if(width!==undefined)checkBitmapSize(width,height)
  return width!==undefined
}

export function checkStoredImage(value) {
  if(!value)return
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if(!match)throw Error('Недопустимый формат изображения')
  const encoded=match[2].slice(0,Math.floor(1024*1024/3)*4)
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
  inspectImageHeader(bytes,match[1])
}

export function checkBitmapSize(width,height) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||
      width>16000||height>16000||width*height>32_000_000)
    throw Error('Изображение слишком большое для обработки')
}
