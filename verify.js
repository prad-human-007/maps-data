import { convertToCsv } from './src/csvExport.js';
import { normalizePlace } from './src/placeNormalizer.js';
import { generateSearchQueries } from './src/searchPlanner.js';
import { ensureDirectoryExists } from './src/utils.js';

console.log('Verifying imports and modules...');

try {
  console.log('Testing query planner generation...');
  const queries = generateSearchQueries('Pune');
  console.log('Success, queries generated count:', queries.length);

  console.log('Testing csvExport module with empty list...');
  const csv = convertToCsv([]);
  console.log('Success, CSV headers generated length:', csv.length);

  console.log('Testing placeNormalizer with dummy place...');
  const dummyPlace = {
    id: 'place_123',
    displayName: { text: 'Test Company' },
    formattedAddress: '123 Main St',
    location: { latitude: 10, longitude: 20 }
  };
  const normalized = normalizePlace(dummyPlace, ['query']);
  console.log('Success, normalized object name:', normalized.name);

  console.log('Testing directory utility...');
  await ensureDirectoryExists('./data/results.json');
  console.log('Success, directory check passed.');

  console.log('\n==================================================');
  console.log('All backend module imports and basic checks PASSED!');
  console.log('==================================================');
  process.exit(0);
} catch (error) {
  console.error('\n==================================================');
  console.error('VERIFICATION FAILED:', error);
  console.log('==================================================');
  process.exit(1);
}
