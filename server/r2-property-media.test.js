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
