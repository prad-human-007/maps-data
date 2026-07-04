import { Parser } from 'json2csv';

/**
 * Converts a list of normalized company objects into a CSV string.
 * @param {object[]} companies - List of company objects.
 * @returns {string} The CSV formatted data.
 */
export function convertToCsv(companies) {
  if (!companies || companies.length === 0) {
    return 'Name,Address,Phone,Website,Google Maps Link,Primary Type,Types,Business Status,Rating,Reviews Count,Latitude,Longitude,Is Manufacturer,Industry Subsector,AI Confidence,AI Classification Reason,Date Fetched\n';
  }

  const fields = [
    { label: 'Name', value: 'name' },
    { label: 'Address', value: 'address' },
    { label: 'Phone', value: 'phone' },
    { label: 'Website', value: 'website' },
    { label: 'Google Maps Link', value: 'googleMapsUrl' },
    { label: 'Primary Type', value: 'primaryType' },
    { label: 'Types', value: (row) => row.types ? row.types.join(' | ') : '' },
    { label: 'Business Status', value: 'businessStatus' },
    { label: 'Rating', value: 'rating' },
    { label: 'Reviews Count', value: 'userRatingCount' },
    { label: 'Latitude', value: 'lat' },
    { label: 'Longitude', value: 'lng' },
    { label: 'Is Manufacturer', value: 'isManufacturer' },
    { label: 'Industry Subsector', value: 'industry' },
    { label: 'AI Confidence', value: 'confidence' },
    { label: 'AI Classification Reason', value: 'reason' },
    { label: 'Date Fetched', value: 'fetchedAt' }
  ];

  try {
    const parser = new Parser({ fields });
    return parser.parse(companies);
  } catch (error) {
    console.error('Error generating CSV content:', error);
    throw error;
  }
}
