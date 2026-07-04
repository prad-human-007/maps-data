/**
 * Standardizes a raw Google Place object into the internal Company model.
 * Handles missing fields and formatting discrepancies.
 * 
 * @param {object} place - Raw Google Place details.
 * @param {string[]} sourceQueries - The query strings that returned this place.
 * @returns {object} Standardized Company object.
 */
export function normalizePlace(place, sourceQueries = []) {
  if (!place || !place.id) {
    throw new Error('Invalid place object provided for normalization.');
  }

  return {
    placeId: place.id,
    name: place.displayName?.text || '',
    address: place.formattedAddress || '',
    phone: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
    website: place.websiteUri || '',
    googleMapsUrl: place.googleMapsUri || '',
    primaryType: place.primaryType || '',
    types: place.types || [],
    businessStatus: place.businessStatus || '',
    rating: typeof place.rating === 'number' ? place.rating : null,
    userRatingCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
    lat: place.location?.latitude || null,
    lng: place.location?.longitude || null,

    // AI-generated fields, initialized to default/null
    isManufacturer: null,
    industry: '',
    confidence: null,
    reason: '',

    // Metadata
    sourceQueries: sourceQueries,
    fetchedAt: new Date().toISOString()
  };
}

/**
 * Normalizes multiple raw place details and combines metadata.
 * @param {object[]} detailedPlaces - Array of detailed place objects from Google Place Details.
 * @param {object} queryMap - Mapping of placeId to search queries that found it.
 * @returns {object[]} Array of normalized Company objects.
 */
export function normalizeBulkPlaces(detailedPlaces, queryMap = {}) {
  return detailedPlaces.map(place => {
    const queries = queryMap[place.id] || [];
    return normalizePlace(place, queries);
  });
}
