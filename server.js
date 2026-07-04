import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import pLimit from 'p-limit';

// Load environment variables
dotenv.config();

// Imports from local modules
import { geocodeArea } from './src/geocode.js';
import { generateSearchQueries } from './src/searchPlanner.js';
import { searchPlacesForQuery, fetchBulkPlaceDetails } from './src/googlePlaces.js';
import { normalizeBulkPlaces } from './src/placeNormalizer.js';
import { enrichBulkCompanies } from './src/openaiEnrichment.js';
import { convertToCsv } from './src/csvExport.js';
import { writeJsonFile, readJsonFile } from './src/utils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE_PATH = path.join(__dirname, 'data', 'results.json');

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Basic route to serve UI
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/**
 * POST /api/search
 * Body: { area, maxResults, useOpenAI, keywords }
 */
app.post('/api/search', async (req, res) => {
  try {
    const { area, maxResults = 100, useOpenAI = false, keywords = [] } = req.body;

    if (!area || typeof area !== 'string' || area.trim() === '') {
      return res.status(400).json({ error: 'The "area" field is required and must be a valid string.' });
    }

    console.log(`Starting search pipeline for: "${area}" (Max Results: ${maxResults}, OpenAI Enrichment: ${useOpenAI})`);

    // Step A: Geocode the area
    console.log(`[Step A] Geocoding area: "${area}"...`);
    const geocodeResult = await geocodeArea(area);
    console.log(`[Step A] Geocode success: Lat=${geocodeResult.lat}, Lng=${geocodeResult.lng}, Address="${geocodeResult.formattedAddress}"`);

    // Step B: Generate search queries
    console.log('[Step B] Generating search queries...');
    const queries = generateSearchQueries(geocodeResult.formattedAddress, keywords);
    console.log(`[Step B] Generated ${queries.length} queries to execute.`);

    // Step C: Call Google Places Text Search New (with pagination)
    console.log('[Step C] Running bulk Places Text Search...');
    const queryMap = {}; // placeId -> array of queries that matched
    const uniqueRawPlaces = [];
    const seenPlaceIds = new Set();

    // Concurrency limit for text search queries (2 queries in parallel)
    const searchLimit = pLimit(2);
    const searchPromises = queries.map(query => 
      searchLimit(async () => {
        const results = await searchPlacesForQuery(query, geocodeResult.viewport, maxResults);
        return { query, results };
      })
    );

    const searchResults = await Promise.all(searchPromises);

    // Aggregate and deduplicate places from all query results
    for (const { query, results } of searchResults) {
      for (const place of results) {
        if (!place.id) continue;
        
        if (!queryMap[place.id]) {
          queryMap[place.id] = [];
        }
        if (!queryMap[place.id].includes(query)) {
          queryMap[place.id].push(query);
        }

        if (!seenPlaceIds.has(place.id)) {
          seenPlaceIds.add(place.id);
          uniqueRawPlaces.push(place);
        }
      }
    }

    console.log(`[Step C] Search found ${seenPlaceIds.size} unique places across all queries.`);

    // Slice results to target maxResults
    const targetPlaceIds = Array.from(seenPlaceIds).slice(0, maxResults);
    console.log(`[Step D] Fetching details for ${targetPlaceIds.length} companies (sliced to maxResults: ${maxResults})...`);

    // Step E: Fetch Place Details for unique places
    const detailedPlaces = await fetchBulkPlaceDetails(targetPlaceIds);
    console.log(`[Step E] Successfully fetched details for ${detailedPlaces.length} companies.`);

    // Fallback: If details fetch failed or returned fewer results, merge back from text search results
    const detailedPlacesMap = new Map(detailedPlaces.map(p => [p.id, p]));
    const finalDetailedPlaces = targetPlaceIds.map(id => {
      if (detailedPlacesMap.has(id)) {
        return detailedPlacesMap.get(id);
      }
      // If details failed, fallback to the text search raw result
      return uniqueRawPlaces.find(p => p.id === id);
    }).filter(Boolean);

    // Step F: Normalize data
    console.log('[Step F] Normalizing places data...');
    let normalizedCompanies = normalizeBulkPlaces(finalDetailedPlaces, queryMap);

    // Step G: Optional AI enrichment (OpenAI with Gemini fallback)
    const hasOpenAi = process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'YOUR_OPENAI_API_KEY';
    const hasGemini = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'YOUR_GEMINI_API_KEY';

    if (useOpenAI && (hasOpenAi || hasGemini)) {
      console.log('[Step G] Starting AI enrichment and classification...');
      normalizedCompanies = await enrichBulkCompanies(normalizedCompanies);
      console.log('[Step G] AI enrichment completed.');
    } else if (useOpenAI) {
      console.warn('[Step G] AI enrichment requested, but neither OpenAI nor Gemini API keys are configured.');
    }

    // Step H: Save results temporarily to data/results.json
    console.log(`[Step H] Saving ${normalizedCompanies.length} results to: ${DATA_FILE_PATH}`);
    await writeJsonFile(DATA_FILE_PATH, {
      area: geocodeResult.formattedAddress,
      total: normalizedCompanies.length,
      results: normalizedCompanies
    });

    console.log('Search pipeline completed successfully!');
    res.json({
      area: geocodeResult.formattedAddress,
      total: normalizedCompanies.length,
      results: normalizedCompanies
    });

  } catch (error) {
    console.error('Error handling /api/search:', error.message);
    res.status(500).json({ error: error.message || 'An internal server error occurred.' });
  }
});

/**
 * GET /api/export.csv
 * Exports the latest search result as a CSV file download.
 */
app.get('/api/export.csv', async (req, res) => {
  try {
    const data = await readJsonFile(DATA_FILE_PATH);
    if (!data || !data.results || data.results.length === 0) {
      return res.status(404).send('No search results available to export. Please run a search first.');
    }

    const csvContent = convertToCsv(data.results);
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `manufacturing-leads-${dateStr}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvContent);
  } catch (error) {
    console.error('Error handling /api/export.csv:', error.message);
    res.status(500).send(`Failed to generate CSV: ${error.message}`);
  }
});

// Start Express Server
app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`Manufacturing Lead Finder running at http://localhost:${PORT}`);
  console.log(`==================================================`);
});
