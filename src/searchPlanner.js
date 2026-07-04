export const DEFAULT_MANUFACTURING_KEYWORDS = [
  "manufacturer",
  "manufacturing company",
  "factory",
  "industrial company",
  "engineering works",
  "fabrication company",
  "machine shop",
  "supplier",
  "industrial equipment supplier",
  "packaging manufacturer",
  "plastic manufacturer",
  "metal manufacturer",
  "auto parts manufacturer"
];

/**
 * Generates search queries based on the keywords and area.
 * @param {string} area - The geocoded area name.
 * @param {string[]} [keywords] - Custom keywords if provided.
 * @returns {string[]} List of search queries.
 */
export function generateSearchQueries(area, keywords = DEFAULT_MANUFACTURING_KEYWORDS) {
  const queryKeywords = (keywords && keywords.length > 0) ? keywords : DEFAULT_MANUFACTURING_KEYWORDS;
  return queryKeywords.map(kw => `${kw} in ${area}`);
}
