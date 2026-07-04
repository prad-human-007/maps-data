import axios from 'axios';
import pLimit from 'p-limit';

const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

// Flag to abort OpenAI requests if keys are invalid, out of balance, or down
let hasEnrichmentFailed = false;

/**
 * Call OpenAI Chat Completions API with Structured Outputs to classify and enrich a company.
 * @param {object} company - The normalized Company object.
 * @returns {Promise<object>} Enriched company object with AI fields filled.
 */
export async function enrichCompany(company) {
  if (hasEnrichmentFailed) {
    return company;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === 'YOUR_OPENAI_API_KEY') {
    console.warn('OpenAI API key not configured. Skipping enrichment.');
    hasEnrichmentFailed = true;
    return company;
  }

  const prompt = `
Please analyze the following business details:
Name: ${company.name}
Address: ${company.address}
Website: ${company.website}
Primary Type: ${company.primaryType}
Google Maps Category Types: ${JSON.stringify(company.types)}

Determine if this is a manufacturing company (a business that manufactures physical goods, operates a factory/plant, or fabricates raw materials - NOT a pure distributor, retailer, wholesaler, consultant, trader, or software provider). Identify the industry, assign a confidence score (0.0 to 1.0), and provide a concise 1-sentence reasoning.
`;

  try {
    const response = await axios.post(
      OPENAI_API_URL,
      {
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are an industrial data classifier. Assess if businesses are manufacturers and infer their industry sub-sector.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'company_analysis',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                isManufacturer: {
                  type: 'boolean',
                  description: 'Whether this business manufactures physical products/components.'
                },
                industry: {
                  type: 'string',
                  description: 'Specific industry category (e.g. Metal Fabrication, Chemical, Automotive, Electronics, Packaging, Plastic Molding, Industrial Machinery, Food Processing, etc.).'
                },
                confidence: {
                  type: 'number',
                  description: 'Confidence rating from 0.0 (low) to 1.0 (high).'
                },
                reason: {
                  type: 'string',
                  description: 'A 1-sentence explanation of why it was classified this way.'
                }
              },
              required: ['isManufacturer', 'industry', 'confidence', 'reason'],
              additionalProperties: false
            }
          }
        },
        temperature: 0.1
      },
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        }
      }
    );

    const result = JSON.parse(response.data.choices[0].message.content);

    return {
      ...company,
      isManufacturer: result.isManufacturer,
      industry: result.industry,
      confidence: result.confidence,
      reason: result.reason
    };
  } catch (error) {
    console.error(`Error/quota limit encountered for company "${company.name}" with OpenAI:`, error.response?.data || error.message);
    console.warn('OpenAI error occurred. Skipping OpenAI enrichment for the remaining items in this batch.');
    hasEnrichmentFailed = true;
    // Return company unchanged on error
    return company;
  }
}

/**
 * Enriches multiple companies concurrently with rate control.
 * @param {object[]} companies - List of normalized Company objects.
 * @returns {Promise<object[]>} List of enriched Company objects.
 */
export async function enrichBulkCompanies(companies) {
  hasEnrichmentFailed = false; // Reset flag for new search batch

  // Use p-limit to run 2 OpenAI completions concurrently
  const limit = pLimit(2);
  const enrichmentPromises = companies.map(company => 
    limit(() => enrichCompany(company))
  );

  return await Promise.all(enrichmentPromises);
}
