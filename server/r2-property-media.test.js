import {expect, it} from 'vitest'
import environments from '../config/environments.json' with {type:'json'}
import {r2PhotoUrl} from '../src/lib/r2PropertyMedia.js'
import {createR2PropertyMediaHandler} from './r2-property-media.js'

const origin = 'https://dev.kohaus.pages.dev'
const config = {url:`https://${environments.developmentProjectRef}.supabase.co`,key:'test',r2Development:true}
const jpeg = Uint8Array.of(255,216,255,1,2,3)

it('uploads to DEV, reads saved bytes across requests and gates private photos',async()=>{
 const objects = new Map()
 let published = false
 const fetcher = async url => {
  if (url.pathname==='/auth/v1/user') return Response.json({id:'tester'})
  if (url.pathname.endsWith('/dashboard_users')) return Response.json([{role:'editor'}])
  expect(url.pathname).toBe('/rest/v1/public_properties')
  expect(url.searchParams.get('off_market')).toBe('eq.false')
  return Response.json(published?[{id:'public'}]:[])
 }
 const env = {
  SUPABASE_SECRET_KEY:'test-only',
  PROPERTY_MEDIA_R2:{
   async put(path,file) { objects.set(path,{size:file.size,type:file.type,body:await file.arrayBuffer()}) },
   async get(path) {
    const file = objects.get(path)
    return file && {body:file.body,size:file.size,writeHttpMetadata:headers=>headers.set('Content-Type',file.type)}
   },
  },
 }
 const handler = createR2PropertyMediaHandler(config,fetcher)
 const post = (body,type) => new Request(origin+'/api/property-media',{
  method:'POST',headers:{Origin:origin,Authorization:'Bearer dev-user','Content-Type':type},body,
 })
 const uploaded = await handler({env,request:post(jpeg,'image/jpeg')})
 expect(uploaded.status).toBe(201)
 const {path} = await uploaded.json()
 const publicRequest = new Request(origin+r2PhotoUrl(path))
 expect((await handler({env,request:publicRequest})).status).toBe(404)
 const signature = await handler({env,request:post(JSON.stringify([path]),'application/json')})
 const [{url}] = await signature.json()
 const reloaded = createR2PropertyMediaHandler(config,fetcher)
 const image = await reloaded({env,request:new Request(origin+url)})
 expect(image.headers.get('Content-Type')).toBe('image/jpeg')
 expect(new Uint8Array(await image.arrayBuffer())).toEqual(jpeg)
 published = true
 expect((await handler({env,request:publicRequest})).status).toBe(200)
 const prod = createR2PropertyMediaHandler({...config,production:true},fetcher)
 expect((await prod({env,request:publicRequest})).status).toBe(404)
 const prodEnv = {...env,PROPERTY_MEDIA_R2_PROD:env.PROPERTY_MEDIA_R2,PROPERTY_MEDIA_R2_SIGNING_SECRET:'production-test'}
 expect((await prod({env:prodEnv,request:publicRequest})).status).toBe(200)
 expect((await prod({env:prodEnv,request:post(jpeg,'image/jpeg')})).status).toBe(409)
 const enabled = createR2PropertyMediaHandler({...config,production:true,r2ProductionUpload:true},fetcher)
 expect((await enabled({env:prodEnv,request:post(jpeg,'image/jpeg')})).status).toBe(201)
})

it.each([
 {name:'DEV', production:false, binding:'PROPERTY_MEDIA_R2'},
 {name:'PROD', production:true, binding:'PROPERTY_MEDIA_R2_PROD'},
])('cleans retired media only in the $name bucket', async ({production, binding}) => {
 const path = 'r2/12345678-1234-1234-1234-123456789abc.jpg'
 const thumbnail = 'r2/12345678-1234-1234-1234-123456789abc.webp'
 const shared = 'r2/22345678-1234-1234-1234-123456789abc.jpg'
 const objects = new Set([path, thumbnail, shared])
 let role = 'editor'
 let failStorage = false
 let deletedPropertyCount = 0
 const fetcher = async (url, options) => {
  if (url.pathname === '/auth/v1/user') return Response.json({id:'tester'})
  if (url.pathname.endsWith('/dashboard_users')) return Response.json([{role}])
  if (url.pathname.endsWith('/property_media_removals')) return new Response(null,{status:204})
  expect(url.pathname).toBe('/rest/v1/rpc/retire_property_media')
  expect(options.headers.apikey).toBe('test-only')
  expect(JSON.parse(options.body)).toEqual({target_id:'property-test', delete_property:!failStorage})
  deletedPropertyCount++
  return Response.json([path, thumbnail])
 }
 const env = {
  SUPABASE_SECRET_KEY:'test-only',
  [production ? 'PROPERTY_MEDIA_R2' : 'PROPERTY_MEDIA_R2_PROD']:{delete:() => { throw new Error('Wrong environment bucket') }},
  [binding]:{async delete(keys) {
   if (failStorage) throw new Error('test failure')
   keys.forEach(key => objects.delete(key))
  }},
 }
 const request = (method = 'DELETE') => new Request(origin+'/api/property-media?propertyId=property-test', {
  method,headers:{Origin:origin,Authorization:'Bearer dev-user'},
 })
 const handler = createR2PropertyMediaHandler({...config,production}, fetcher)
 expect((await handler({env:{},request:request()})).status).toBe(404)
 role = 'viewer'
 expect((await handler({env,request:request()})).status).toBe(403)
 expect(deletedPropertyCount).toBe(0)
 role = 'editor'
 expect(await (await handler({env,request:request()})).json()).toEqual({cleanupPending:false})
 expect([...objects]).toEqual([shared])
 failStorage = true
 expect(await (await handler({env,request:request('PATCH')})).json()).toEqual({cleanupPending:true})
})
