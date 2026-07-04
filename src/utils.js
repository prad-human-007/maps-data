import fs from 'fs/promises';
import path from 'path';

/**
 * Ensures that the directory for a given file path exists.
 * @param {string} filePath - Path of the file.
 */
export async function ensureDirectoryExists(filePath) {
  const dir = path.dirname(filePath);
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
}

/**
 * Safely writes JSON content to a file.
 * @param {string} filePath - Absolute path to write JSON.
 * @param {any} data - Content to write.
 */
export async function writeJsonFile(filePath, data) {
  await ensureDirectoryExists(filePath);
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * Safely reads JSON content from a file, returning default value if not found.
 * @param {string} filePath - Absolute path to read JSON.
 * @param {any} defaultValue - Fallback value if file doesn't exist.
 * @returns {Promise<any>} Parsed JSON content or default value.
 */
export async function readJsonFile(filePath, defaultValue = null) {
  try {
    const data = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return defaultValue;
    }
    throw err;
  }
}
