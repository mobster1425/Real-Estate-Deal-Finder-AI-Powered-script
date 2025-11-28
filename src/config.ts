/**
 * Configuration module - loads environment variables and provides defaults
 */

import dotenv from 'dotenv';
import path from 'path';

// Load .env file from project root
dotenv.config({ path: path.resolve(__dirname, '../.env') });

/**
 * Google AI API Key (Gemini) - required for Phase 2+
 */
export const GOOGLE_API_KEY: string = process.env.GOOGLE_API_KEY || '';

/**
 * Target URL for scraping
 */
export const TARGET_URL: string = process.env.TARGET_URL || 'https://www.hubzu.com/ca/auctions';

/**
 * Number of pages to scrape
 */
export const PAGES_TO_SCRAPE: number = parseInt(process.env.PAGES_TO_SCRAPE || '3', 10);

/**
 * Data directory path
 */
export const DATA_DIR: string = path.resolve(__dirname, '../data');

/**
 * Raw listings output file path
 */
export const RAW_LISTINGS_PATH: string = path.join(DATA_DIR, 'raw_listings.json');

/**
 * Analyzed listings output file path (Phase 2 - distress analysis)
 */
export const ANALYZED_LISTINGS_PATH: string = path.join(DATA_DIR, 'analyzed_listings.json');

/**
 * Condition analyzed listings output file path (Phase 3 - vision analysis)
 */
export const CONDITION_ANALYZED_PATH: string = path.join(DATA_DIR, 'condition_analyzed_listings.json');

/**
 * Final CSV output file path
 */
export const CSV_OUTPUT_PATH: string = path.join(DATA_DIR, 'prime_investment_deals.csv');

/**
 * Scraper configuration
 */
export const SCRAPER_CONFIG = {
  targetUrl: TARGET_URL,
  pagesToScrape: PAGES_TO_SCRAPE,
  minDelayMs: 1000,  // 1 second minimum delay
  maxDelayMs: 3000,  // 3 seconds maximum delay
  maxRetries: 3,
  headless: (process.env.HEADLESS || 'true').toLowerCase() !== 'false',
};

/**
 * AI Model configuration
 */
export const AI_CONFIG = {
  model: 'gemini-2.5-flash',
  maxRetries: 3,
  concurrencyLimit: 3,
  delayBetweenRequests: 500, // ms
};

/**
 * Validate required configuration for a specific phase
 */
export function validateConfig(phase: number): void {
  if (phase === 1 && !TARGET_URL) {
    throw new Error('❌ TARGET_URL is required for Phase 1. Please set it in .env file. (Default: https://www.hubzu.com/ca/auctions)');
  }

  if (phase >= 2 && !GOOGLE_API_KEY) {
    throw new Error('❌ GOOGLE_API_KEY is required for Phase 2+. Please set it in .env file.');
  }

  console.log('✅ Configuration validated successfully');

  if (phase === 1) {
    console.log(`   📍 Target URL: ${TARGET_URL}`);
    console.log(`   📄 Pages to scrape: ${PAGES_TO_SCRAPE}`);
    console.log(`   🖥️  Headless: ${SCRAPER_CONFIG.headless ? 'yes' : 'no (headed)'}`);
  }

  if (phase >= 2) {
    console.log(`   🤖 AI Model: ${AI_CONFIG.model}`);
  }
}
