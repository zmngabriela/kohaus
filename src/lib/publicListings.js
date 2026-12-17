export const publishedListingStatuses = ['active', 'reserved', 'closed']
export const isPublishedListing = property => publishedListingStatuses.includes(property.status)
export const belongsInCatalog = (property, offMarket) => isPublishedListing(property) && (offMarket ? property.offMarket : !property.offMarket || property.status === 'closed')
export function listingLabels(property, language) {
  const copy = { pt: ['Vendido', 'Alugado', 'Imagem ilustrativa', 'Reservado'], es: ['Vendido', 'Alquilado', 'Imagen ilustrativa', 'Reservado'], en: ['Sold', 'Rented', 'Illustrative image', 'Reserved'] }[language] || ['Sold', 'Rented', 'Illustrative image', 'Reserved']
  return [property.status === 'closed' ? copy[property.operation === 'alquilar' ? 1 : 0] : property.status === 'reserved' ? copy[3] : null, property.offMarket ? copy[2] : null].filter(Boolean)
}

export const closedListingsLast = (left, right) => Number(left.status === 'closed') - Number(right.status === 'closed')
