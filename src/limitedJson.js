// Bound untrusted responses even when Content-Length is absent or inaccurate.
export async function readLimitedJson(response, limit=8*1024*1024) {
  const declared=Number(response.headers.get('content-length'))
  if (declared>limit) {
    await response.body?.cancel()
    throw Error('Ответ источника слишком большой')
  }
  if (!response.body) throw Error('Пустой ответ источника')
  const reader=response.body.getReader(), decoder=new TextDecoder()
  let bytes=0, text=''
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      bytes+=value.byteLength
      if (bytes>limit) {
        await reader.cancel()
        throw Error('Ответ источника слишком большой')
      }
      text+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(text+decoder.decode())
  } finally { reader.releaseLock() }
}
