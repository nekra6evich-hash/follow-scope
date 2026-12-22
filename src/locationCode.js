// Recover a short Open Location Code only near an independently named place.
const alphabet='23456789CFGHJMPQRVWX'
// Reject a conflicting printed postcode only when the map supplies one.
export function matchesLocationPostcode(printed,address){
  if(!/^\d{2}-\d{3}$/.test(printed||''))return true
  const found=String(address||'').match(/(?:^|[^\d])(\d{2}-\d{3})(?!\d)/)?.[1]
  return !found||found===printed
}
export function shortCodePoint(code,lat,lng){
  if(!/^[23456789CFGHJMPQRVWX]{4}\+[23456789CFGHJMPQRVWX]{2}$/i.test(code||'')||
    !Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>=89||Math.abs(lng)>=179)return null
  let a=lat+90,b=lng+180,prefix=''
  for(const size of [20,1]){
    const x=Math.floor(a/size),y=Math.floor(b/size)
    if(x>=20||y>=20)return null
    prefix+=alphabet[x]+alphabet[y];a-=x*size;b-=y*size
  }
  const full=prefix+code.toUpperCase().replace('+','')
  let y=-90,x=-180
  for(let i=0;i<5;i++){
    const size=20/20**i
    y+=alphabet.indexOf(full[i*2])*size;x+=alphabet.indexOf(full[i*2+1])*size
  }
  y+=.0000625;x+=.0000625
  if(y-lat>.5)y--;else if(lat-y>.5)y++
  if(x-lng>.5)x--;else if(lng-x>.5)x++
  const meters=Math.hypot((y-lat)*111320,(x-lng)*111320*Math.cos(lat*Math.PI/180))
  return meters<=1000?{lat:y,lng:x}:null
}
