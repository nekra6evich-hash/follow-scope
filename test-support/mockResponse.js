// Stream mock responses through the same bounded reader as real fetch responses.
export function mockJsonResponse(getJson) {
  const body=new ReadableStream({
    async start(controller) {
      try {
        controller.enqueue(new TextEncoder().encode(JSON.stringify(await getJson())))
        controller.close()
      } catch(error) { controller.error(error) }
    }
  })
  return new Response(body,{status:200})
}
