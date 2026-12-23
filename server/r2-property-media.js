import {validatePhotoContent} from '../src/lib/mediaSecurity.js'
import {isR2Photo, r2PhotoUrl} from '../src/lib/r2PropertyMedia.js'

const maxBytes = 20 * 1024 * 1024
const encoder = new TextEncoder()
const reply = (status, data) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}})

async function proofKey(secret) {
 return crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify'])
}

async function crmRole(config, token, fetcher) {
 if (!token) return null
 const signal = AbortSignal.timeout(10000)
 const headers = {apikey:config.key, Authorization:`Bearer ${token}`}
 const user = await fetcher(new URL('/auth/v1/user',config.url), {headers,signal})
 if (!user.ok) return null
 const {id} = await user.json()
 if (!id) return null
 const endpoint = new URL('/rest/v1/dashboard_users',config.url)
 endpoint.search = new URLSearchParams({select:'role',user_id:`eq.${id}`,limit:'1'})
 const access = await fetcher(endpoint, {headers,signal})
 return access.ok ? (await access.json())[0]?.role : null
}

async function published(config, key, fetcher) {
 const endpoint = new URL('/rest/v1/public_properties', config.url)
 const headers = {apikey:config.key}
 if (config.key?.includes('.')) headers.Authorization = `Bearer ${config.key}`
 endpoint.search = new URLSearchParams({select:'id',status:'in.(active,reserved,closed)',off_market:'eq.false',limit:'1'})
 for (const field of ['path','thumbnailPath']) {
  endpoint.searchParams.set('photos',`cs.${JSON.stringify([{[field]:key}])}`)
  const response = await fetcher(endpoint, {headers,signal:AbortSignal.timeout(10000)})
  if (!response.ok) throw new Error('Public catalog unavailable')
  if ((await response.json()).length) return true
 }
 return false
}

export function createR2PropertyMediaHandler(config, fetcher = fetch) {
 return async ({request, env}) => {
  const url = new URL(request.url)
  const bucket = config.production ? env.PROPERTY_MEDIA_R2_PROD : env.PROPERTY_MEDIA_R2
  const signingSecret = config.production ? env.PROPERTY_MEDIA_R2_SIGNING_SECRET : env.SUPABASE_SECRET_KEY
  if ((!config.production && !config.r2Development) || !bucket) {
   return reply(404, {error:'not_available'})
  }

  try {
   if (['DELETE','PATCH'].includes(request.method)) {
    if (request.headers.get('Origin') !== url.origin) return reply(403, {error:'invalid_origin'})
    const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1]
    if (!['admin','editor'].includes(await crmRole(config,token,fetcher))) return reply(403, {error:'forbidden'})
    const propertyId = url.searchParams.get('propertyId')
    if (!propertyId || propertyId.length > 200) return reply(400, {error:'invalid_property'})
    if (!env.SUPABASE_SECRET_KEY) return reply(503, {error:'media_unavailable'})
    const secret = env.SUPABASE_SECRET_KEY
    const response = await fetcher(new URL('/rest/v1/rpc/retire_property_media',config.url), {
     method:'POST',
     headers:{apikey:secret, 'Content-Type':'application/json', ...(secret.includes('.') ? {Authorization:`Bearer ${secret}`} : {})},
     body:JSON.stringify({target_id:propertyId, delete_property:request.method === 'DELETE'}),
     signal:AbortSignal.timeout(10000),
    })
    if (!response.ok) return reply(503, {error:'delete_unavailable'})
    const paths = await response.json()
    try {
     for (let offset=0; offset<paths.length; offset+=100) {
      const keys = paths.slice(offset,offset+100)
      await bucket.delete(keys)
      const pending = new URL('/rest/v1/property_media_removals',config.url)
      pending.search = new URLSearchParams({property_id:`eq.${propertyId}`,path:`in.(${keys.join(',')})`})
      const acknowledged = await fetcher(pending,{
       method:'DELETE',
       headers:{apikey:secret, ...(secret.includes('.') ? {Authorization:`Bearer ${secret}`} : {})},
       signal:AbortSignal.timeout(10000),
      })
      if (!acknowledged.ok) throw new Error('Could not acknowledge R2 cleanup')
     }
     return reply(200,{cleanupPending:false})
    } catch (error) {
     console.error('R2 property media cleanup failed', error)
     return reply(200,{cleanupPending:true})
    }
   }

   if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return reply(403, {error:'invalid_origin'})
    const role = await crmRole(config, request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1], fetcher)
    if (!role) return reply(403, {error:'forbidden'})
    if (request.headers.get('Content-Type') === 'application/json') {
     if (!signingSecret) return reply(503, {error:'signing_unavailable'})
     const paths = JSON.parse(new TextDecoder().decode(await readBody(request, 64 * 1024)))
     if (!Array.isArray(paths) || paths.length > 500 || !paths.every(isR2Photo)) return reply(400, {error:'invalid_paths'})
     const expires = Math.floor(Date.now()/1000) + 3600
     const key = await proofKey(signingSecret)
     const urls = await Promise.all(paths.map(async path => {
      const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`kohaus-r2-photo:${expires}:${path}`))
      const proof = Array.from(new Uint8Array(signature), byte=>byte.toString(16).padStart(2,'0')).join('')
      return {path, url:`${r2PhotoUrl(path)}&expires=${expires}&proof=${proof}`}
     }))
     return reply(200,urls)
    }

    if (!['admin','editor'].includes(role)) return reply(403, {error:'forbidden'})
    if (config.production && !config.r2ProductionUpload) return reply(409, {error:'uploads_disabled'})
    if (!signingSecret) return reply(503, {error:'signing_unavailable'})
    const file = new Blob([await readBody(request,maxBytes)], {type:request.headers.get('Content-Type') || ''})
    let extension
    try { extension = await validatePhotoContent(file) } catch { return reply(415, {error:'invalid_image'}) }
    const path = `r2/${crypto.randomUUID()}.${extension}`
    await bucket.put(path,file,{httpMetadata:{contentType:file.type}})
    return reply(201,{path})
   }

   if (!['GET','HEAD'].includes(request.method)) return reply(405, {error:'method_not_allowed'})
   const path = url.searchParams.get('key')
   if (!isR2Photo(path)) return reply(404, {error:'not_found'})
   const expires = url.searchParams.get('expires')
   const proof = url.searchParams.get('proof')
   let signed = false
   if (signingSecret && /^\d{10}$/.test(expires) && Number(expires)>Date.now()/1000 && /^[a-f0-9]{64}$/.test(proof)) {
    const key = await proofKey(signingSecret)
    const bytes = Uint8Array.from(proof.match(/../g), value=>Number.parseInt(value,16))
    signed = await crypto.subtle.verify('HMAC',key,bytes,encoder.encode(`kohaus-r2-photo:${expires}:${path}`))
   }
   if (!signed && !await published(config,path,fetcher)) return reply(404,{error:'not_found'})
   const object = await (request.method==='HEAD' ? bucket.head(path) : bucket.get(path))
   if (!object) return reply(404,{error:'not_found'})
   const headers = new Headers({'Cache-Control':signed?'private, no-store':'public, max-age=60','X-Content-Type-Options':'nosniff'})
   object.writeHttpMetadata(headers)
   headers.set('Content-Length',String(object.size))
   return new Response(request.method==='HEAD'?null:object.body,{headers})
  } catch (error) {
   if (error instanceof RangeError) return reply(413,{error:'too_large'})
   if (error instanceof SyntaxError) return reply(400,{error:'invalid_request'})
   return reply(503,{error:'media_unavailable'})
  }
 }
}

async function readBody(request, limit) {
 const reader = request.body?.getReader()
 if (!reader) throw new SyntaxError('Missing body')
 const chunks = []
 let size = 0
 for (;;) {
  const {done,value} = await reader.read()
  if (done) break
  size += value.byteLength
  if (size > limit) {
   await reader.cancel()
   throw new RangeError('Body too large')
  }
  chunks.push(value)
 }
 return new Uint8Array(await new Blob(chunks).arrayBuffer())
}
