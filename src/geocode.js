import axios from 'axios';

/**
 * Geocodes an address or area name using the Google Maps Geocoding API.
 * @param {string} area - The name of the area (e.g. "Bhosari MIDC Pune").
 * @returns {Promise<{lat: number, lng: number, viewport: {northeast: {lat: number, lng: number}, southwest: {lat: number, lng: number}}}}
 */
export async function geocodeArea(area) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || apiKey === 'YOUR_GOOGLE_MAPS_API_KEY') {
    throw new Error('Google Maps API key is not configured. Please set GOOGLE_MAPS_API_KEY in your .env file.');
  }

  const url = 'https://maps.googleapis.com/maps/api/geocode/json';
  const response = await axios.get(url, {
    params: {
      address: area,
      key: apiKey,
    },
  });

  const data = response.data;
  if (data.status !== 'OK') {
    if (data.status === 'ZERO_RESULTS') {
      throw new Error(`No coordinates found for the area: "${area}". Please try a more specific area name.`);
    }
    throw new Error(`Geocoding API error: ${data.status} - ${data.error_message || 'Unknown error'}`);
  }

  const result = data.results[0];
  const { lat, lng } = result.geometry.location;
  const { northeast, southwest } = result.geometry.viewport;

  return {
    lat,
    lng,
    viewport: {
      northeast,
      southwest,
    },
    formattedAddress: result.formatted_address,
  };
}
