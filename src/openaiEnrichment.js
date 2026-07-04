import axios from 'axios';
import pLimit from 'p-limit';

const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

// Flag to abort AI requests completely if keys are invalid, out of balance, or down
let hasEnrichmentFailed = false;
// Flag to track if OpenAI specifically has failed (so we can try/fallback to Gemini if available)
let openAiFailedThisBatch = false;

/**
 * Creates the classification prompt for a given company.
 */
function createPrompt(company) {
  return `
Please analyze the following business details:
Name: ${company.name}
Address: ${company.address}
Website: ${company.website}
Primary Type: ${company.primaryType}
Google Maps Category Types: ${JSON.stringify(company.types)}

Determine if this is a manufacturing company (a business that manufactures physical goods, operates a factory/plant, or fabricates raw materials - NOT a pure distributor, retailer, wholesaler, consultant, trader, or software provider). Identify the industry, assign a confidence score (0.0 to 1.0), and provide a concise 1-sentence reasoning.
`;
}

/**
 * Enriches a company using Gemini API.
 */
async function enrichWithGemini(company, apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const prompt = createPrompt(company);

  try {
    const response = await axios.post(
      url,
      {
        contents: [
          {
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              isManufacturer: {
                type: 'BOOLEAN',
                description: 'Whether this business manufactures physical products/components.'
              },
              industry: {
                type: 'STRING',
                description: 'Specific industry category (e.g. Metal Fabrication, Chemical, Automotive, Electronics, Packaging, Plastic Molding, Industrial Machinery, Food Processing, etc.).'
              },
              confidence: {
                type: 'NUMBER',
                description: 'Confidence rating from 0.0 (low) to 1.0 (high).'
              },
              reason: {
                type: 'STRING',
                description: 'A 1-sentence explanation of why it was classified this way.'
              }
            },
            required: ['isManufacturer', 'industry', 'confidence', 'reason']
          }
        }
      },
      {
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );

    const candidates = response.data?.candidates;
    if (!candidates || candidates.length === 0) {
      throw new Error('Gemini returned no content candidates.');
    }

    const text = candidates[0].content.parts[0].text;
    const result = JSON.parse(text);

    return {
      ...company,
      isManufacturer: result.isManufacturer,
      industry: result.industry,
      confidence: result.confidence,
      reason: result.reason
    };
  } catch (error) {
    console.error(`Gemini enrichment failed for company "${company.name}":`, error.response?.data || error.message);
    console.warn('Gemini error occurred. Skipping AI enrichment for the remaining items in this batch.');
    hasEnrichmentFailed = true;
    return company;
  }
}

/**
 * Enriches a company using OpenAI API.
 */
async function enrichWithOpenAI(company, apiKey) {
  const prompt = createPrompt(company);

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
}

/**
 * Main enrichment router. Decides whether to use OpenAI, Gemini, or skip.
 * @param {object} company - The normalized Company object.
 * @returns {Promise<object>} Enriched company object.
 */
export async function enrichCompany(company) {
  if (hasEnrichmentFailed) {
    return company;
  }

  const openAiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  const hasOpenAi = openAiKey && openAiKey !== 'YOUR_OPENAI_API_KEY' && openAiKey.trim() !== '';
  const hasGemini = geminiKey && geminiKey !== 'YOUR_GEMINI_API_KEY' && geminiKey.trim() !== '';

  if (!hasOpenAi && !hasGemini) {
    console.warn('Neither OpenAI nor Gemini API keys are configured. Skipping enrichment.');
    hasEnrichmentFailed = true;
    return company;
  }

  // Case 1: Try OpenAI first if present and hasn't failed yet
  if (hasOpenAi && !openAiFailedThisBatch) {
    try {
      return await enrichWithOpenAI(company, openAiKey);
    } catch (error) {
      console.error(`OpenAI error for company "${company.name}":`, error.response?.data || error.message);
      openAiFailedThisBatch = true;
      
      // Fallback to Gemini immediately if available
      if (hasGemini) {
        console.log(`Falling back to Gemini for "${company.name}"...`);
        return await enrichWithGemini(company, geminiKey);
      } else {
        console.warn('No Gemini key available. Skipping AI enrichment for the remaining items.');
        hasEnrichmentFailed = true;
        return company;
      }
    }
  }

  // Case 2: Fall back directly to Gemini
  if (hasGemini) {
    return await enrichWithGemini(company, geminiKey);
  }

  return company;
}

/**
 * Enriches multiple companies concurrently with rate control.
 * @param {object[]} companies - List of normalized Company objects.
 * @returns {Promise<object[]>} List of enriched Company objects.
 */
export async function enrichBulkCompanies(companies) {
  hasEnrichmentFailed = false;
  openAiFailedThisBatch = false;

  // Use p-limit to run 2 AI completions concurrently
  const limit = pLimit(2);
  const enrichmentPromises = companies.map(company => 
    limit(() => enrichCompany(company))
  );

  return await Promise.all(enrichmentPromises);
}
