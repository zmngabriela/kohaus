export const r2MediaEndpoint = '/api/property-media'
export const isR2Photo = (path) => typeof path === 'string' && /^r2\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(path)
export const r2PhotoUrl = (path) => `${r2MediaEndpoint}?key=${encodeURIComponent(path)}`

export async function uploadR2Photo(database, file) {
 const {data} = await database.auth.getSession()
 const token = data?.session?.access_token
 if (!token) throw new Error('Faça login novamente para enviar fotos.')
 const response = await fetch(r2MediaEndpoint, {
  method:'POST',
  headers:{Authorization:`Bearer ${token}`, 'Content-Type':file.type},
  body:file,
 })
 if (!response.ok) throw new Error('Não foi possível enviar a foto ao armazenamento de DEV.')
 const {path} = await response.json()
 if (!isR2Photo(path)) throw new Error('O armazenamento de DEV retornou uma referência inválida.')
 return path
}

export async function cleanR2PropertyMedia(database, propertyId, {deleteProperty = false} = {}) {
 const {data} = await database.auth.getSession()
 const token = data?.session?.access_token
 if (!token) throw new Error('Faça login novamente para excluir o imóvel.')
 const response = await fetch(`${r2MediaEndpoint}?propertyId=${encodeURIComponent(propertyId)}`, {
  method:deleteProperty ? 'DELETE' : 'PATCH',
  headers:{Authorization:`Bearer ${token}`},
 })
 if (!response.ok) throw new Error('Não foi possível excluir o imóvel.')
 const {cleanupPending} = await response.json()
 return cleanupPending
}
