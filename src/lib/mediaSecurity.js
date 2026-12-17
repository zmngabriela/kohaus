import {isR2Photo, r2MediaEndpoint, r2PhotoUrl} from './r2PropertyMedia.js'

const types = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' }
export function safeExternalUrl(value) {
 try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : '' } catch { return '' }
}
export function validatePhoto(file) {
 if (!types[file.type] || file.size > 20 * 1024 * 1024 || file.size === 0) throw new Error('Use JPG, PNG ou WebP de até 20 MB.')
 return types[file.type]
}
export async function validatePhotoContent(file) {
 const extension = validatePhoto(file)
 const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer())
 const png = bytes.slice(0,8).join(',') === '137,80,78,71,13,10,26,10'
 const jpeg = bytes[0]===255 && bytes[1]===216 && bytes[2]===255
 const webp = String.fromCharCode(...bytes.slice(0,4))==='RIFF' && String.fromCharCode(...bytes.slice(8,12))==='WEBP'
 if (!(extension==='png' && png || extension==='jpg' && jpeg || extension==='webp' && webp)) throw new Error('O conteúdo do arquivo não corresponde a uma imagem permitida.')
 return extension
}
// Per-client cache: never share authenticated media capabilities across clients.
const signedCaches = new WeakMap()
export function clearSignedPhotoCache(database) { signedCaches.delete(database) }
export async function signPropertyPhotos(properties, database, bucket, {dashboard = false} = {}) {
 let cache = signedCaches.get(database)
 if (!cache) { cache = new Map(); signedCaches.set(database, cache) }
 const now = Date.now()
 for (const [key, entry] of cache) if (entry.until <= now) cache.delete(key)
 const paths = [...new Set(properties.flatMap(p => p.photos || []).flatMap(p=>[p.path,p.thumbnailPath]).filter(Boolean))]
 if (!paths.length) return properties
 const missing = paths.filter(path=>!isR2Photo(path) && !cache.has(`${bucket}/${path}`))
 if (missing.length) {
  try {
   const { data, error } = await database.storage.from(bucket).createSignedUrls(missing,3600)
   if (error) throw error
   for (const item of data || []) if (item.signedUrl) cache.set(`${bucket}/${item.path}`, {url:item.signedUrl,until:now + 20*60*1000})
  } catch (error) {
   if (!dashboard) throw new Error('Não foi possível carregar as imagens autorizadas.', {cause:error})
   console.warn('Não foi possível carregar as fotos do Supabase.', error)
  }
 }

 const hostname = globalThis.location?.hostname
 const localDev = import.meta.env.VITE_APP_ENV === 'development'
  && ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
 const r2Paths = dashboard && !localDev ? paths.filter(path=>isR2Photo(path) && !cache.has(path)) : []
 if (r2Paths.length) {
  try {
   const {data} = await database.auth.getSession()
   const token = data?.session?.access_token
   if (!token) throw new Error('Sessão indisponível.')
   for (let offset=0; offset<r2Paths.length; offset+=500) {
    const response = await fetch(r2MediaEndpoint, {
     method:'POST', headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
     body:JSON.stringify(r2Paths.slice(offset,offset+500)),
    })
    if (!response.ok) throw new Error(`R2 respondeu com HTTP ${response.status}.`)
    for (const {path,url} of await response.json()) cache.set(path,{url,until:now+20*60*1000})
   }
  } catch (error) {
   console.warn('Não foi possível carregar as fotos privadas do R2.', error)
  }
 }
 const url = path => isR2Photo(path)
  ? (dashboard ? cache.get(path)?.url : '') || (localDev ? 'https://dev.kohaus.pages.dev' : '') + r2PhotoUrl(path)
  : cache.get(`${bucket}/${path}`)?.url || ''
 return properties.map(p=>({...p,photos:(p.photos || []).map(photo=>({...photo,
  url:photo.path ? url(photo.path) : safeExternalUrl(photo.url),
  thumbnailUrl:photo.thumbnailPath ? url(photo.thumbnailPath) : '',
 }))}))
}
// Signed URLs are temporary bearer capabilities and must never be saved to the database.
export function photosForStorage(photos, database, bucket) {
 return photos.map(({thumbnailUrl, ...photo})=>photo.path ? {...photo,url:isR2Photo(photo.path) ? r2PhotoUrl(photo.path) : database.storage.from(bucket).getPublicUrl(photo.path).data.publicUrl} : {...photo,url:safeExternalUrl(photo.url)})
}
