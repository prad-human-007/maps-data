import axios from 'axios';
import pLimit from 'p-limit';

const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const PLACE_DETAILS_URL = (id) => `https://places.googleapis.com/v1/places/${id}`;

// Field masks for Google Places API (New)
const SEARCH_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.primaryType',
  'places.types',
  'places.businessStatus',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.websiteUri',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'nextPageToken'
].join(',');

const DETAIL_FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'primaryType',
  'types',
  'businessStatus',
  'rating',
  'userRatingCount',
  'googleMapsUri',
  'websiteUri',
  'nationalPhoneNumber',
  'internationalPhoneNumber'
].join(',');

/**
 * Performs a text search for a single query with optional viewport restrictions.
 * @param {string} query - The search text (e.g. "manufacturer in Bhosari MIDC Pune").
 * @param {object} [viewport] - Geocoded viewport for location restriction.
 * @param {number} [maxResults] - Target maximum results for this query.
 * @returns {Promise<any[]>} Array of raw places.
 */
export async function searchPlacesForQuery(query, viewport, maxResults = 100) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || apiKey === 'YOUR_GOOGLE_MAPS_API_KEY') {
    throw new Error('Google Maps API key is not configured.');
  }

  const results = [];
  let pageToken = null;
  let keepSearching = true;

  while (keepSearching) {
    const requestBody = {
      textQuery: query,
      languageCode: 'en'
    };

    if (pageToken) {
      requestBody.pageToken = pageToken;
    }

    if (viewport && viewport.northeast && viewport.southwest) {
      requestBody.locationRestriction = {
        rectangle: {
          low: {
            latitude: viewport.southwest.lat,
            longitude: viewport.southwest.lng
          },
          high: {
            latitude: viewport.northeast.lat,
            longitude: viewport.northeast.lng
          }
        }
      };
    }

    try {
      const response = await axios.post(PLACES_SEARCH_URL, requestBody, {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': SEARCH_FIELD_MASK
        }
      });

      const data = response.data;
      if (data.places && data.places.length > 0) {
        results.push(...data.places);
      }

      pageToken = data.nextPageToken;

      // Stop if no more pages or if we reached our requested target results limit
      if (!pageToken || results.length >= maxResults) {
        keepSearching = false;
      }
    } catch (error) {
      console.error(`Error searching Google Places for query "${query}":`, error.response?.data || error.message);
      // Fail gracefully for single query errors so other queries can continue
      keepSearching = false;
    }
  }

  return results;
}

/**
 * Fetches details for a single place ID.
 * @param {string} placeId - The unique Google Place ID.
 * @returns {Promise<object>} The raw Google Place details.
 */
export async function fetchPlaceDetails(placeId) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || apiKey === 'YOUR_GOOGLE_MAPS_API_KEY') {
    throw new Error('Google Maps API key is not configured.');
  }

  const url = PLACE_DETAILS_URL(placeId);
  try {
    const response = await axios.get(url, {
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': DETAIL_FIELD_MASK
      }
    });
    return response.data;
  } catch (error) {
    console.error(`Error fetching Place Details for ID "${placeId}":`, error.response?.data || error.message);
    throw error;
  }
}

/**
 * Co-ordinates multiple search queries with concurrency rate limiting.
 * @param {string[]} queries - List of search queries.
 * @param {object} viewport - Viewport for location restriction.
 * @param {number} maxResults - Target max results in total.
 * @returns {Promise<any[]>} Aggregated list of raw places.
 */
export async function runBulkSearch(queries, viewport, maxResults) {
  // Use p-limit to run 2 search queries concurrently to stay within rate limits safely
  const limit = pLimit(2);
  const searchPromises = queries.map(query => 
    limit(() => searchPlacesForQuery(query, viewport, maxResults))
  );

  const searchResultsArray = await Promise.all(searchPromises);
  
  // Flatten results
  const allPlaces = searchResultsArray.flat();
  return allPlaces;
}

/**
 * Fetches details for a list of unique place IDs using rate limiting.
 * @param {string[]} placeIds - List of unique Google Place IDs.
 * @returns {Promise<any[]>} List of fetched details.
 */
export async function fetchBulkPlaceDetails(placeIds) {
  // Use p-limit to run 4 Place Details queries concurrently
  const limit = pLimit(4);
  const detailsPromises = placeIds.map(placeId => 
    limit(async () => {
      try {
        return await fetchPlaceDetails(placeId);
      } catch (err) {
        // Return null if place details fail for a single place
        return null;
      }
    })
  );

  const detailsResults = await Promise.all(detailsPromises);
  return detailsResults.filter(detail => detail !== null);
}
