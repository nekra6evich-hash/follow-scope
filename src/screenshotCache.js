// Match the original file, never a resized preview or a guessed place name.
export async function hashScreenshot(file,crypto=globalThis.crypto){
  try{
    const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')
  }catch{return null}
}

export function savedForScreenshot(places,hash){
  if(!/^[a-f0-9]{64}$/.test(hash||''))return null
  const matches=places.filter(p=>p.screenshotHash===hash&&Number.isFinite(p.lat)&&
    Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180)
  return matches.length===1?matches[0]:null
}
