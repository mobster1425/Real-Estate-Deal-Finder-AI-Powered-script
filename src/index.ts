/**
 * Main entry point for the Real Estate Scraper
 * Phase 1: Base Scraper - scrapes listings from hubzu.com and saves to JSON
 */

import fs from 'fs';
import { HubzuScraper } from './scraper';
import { validateConfig, DATA_DIR, RAW_LISTINGS_PATH } from './config';
import { Listing } from './types';

/**
 * Ensure the data directory exists
 */
function ensureDataDirectory(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    console.log(`✅ Created data directory: ${DATA_DIR}`);
  }
}

/**
 * Save listings to JSON file
 */
function saveListingsToJson(listings: Listing[], filePath: string): void {
  const jsonContent = JSON.stringify(listings, null, 2);
  fs.writeFileSync(filePath, jsonContent, 'utf-8');
  console.log(`✅ Saved ${listings.length} listings to ${filePath}`);
}

/**
 * Main function - orchestrates the scraping process
 */
async function main(): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('🏠 AI-POWERED REAL ESTATE DEAL FINDER');
  console.log('📌 Phase 1: Web Scraper (hubzu.com)');
  console.log('='.repeat(60) + '\n');

  try {
    // Validate configuration
    validateConfig(1);

    // Ensure data directory exists
    ensureDataDirectory();

    // Initialize and run the scraper
    const scraper = new HubzuScraper();
    const listings = await scraper.scrapeListings();

    if (listings.length === 0) {
      console.log('\n⚠️ No listings were scraped. This could be due to:');
      console.log('   - Bot detection by the website');
      console.log('   - Changed website structure/selectors');
      console.log('   - Network issues');
      console.log('\n📸 Check data/debug_page.png for a screenshot');
      console.log('📝 Check data/debug_page.html for the page source');
    } else {
      // Save listings to JSON
      saveListingsToJson(listings, RAW_LISTINGS_PATH);

      // Print summary
      console.log('\n' + '='.repeat(60));
      console.log('📊 SCRAPING SUMMARY');
      console.log('='.repeat(60));
      console.log(`   Total listings scraped: ${listings.length}`);
      console.log(`   Output file: ${RAW_LISTINGS_PATH}`);

      // Show sample listing
      if (listings.length > 0) {
        console.log('\n📝 Sample listing:');
        const sample = listings[0];
        console.log(`   Address: ${sample.address}`);
        console.log(`   City/State/Zip: ${sample.city}, ${sample.state} ${sample.zip}`);
        console.log(`   Price: $${sample.price.toLocaleString()}`);
        console.log(`   Reserve: ${sample.reserve_price ? '$' + sample.reserve_price.toLocaleString() : 'N/A'}`);
        console.log(`   Beds/Baths: ${sample.beds || '?'} bed / ${sample.baths || '?'} bath`);
        console.log(`   SqFt: ${sample.sqft?.toLocaleString() || 'N/A'}`);
        console.log(`   Year Built: ${sample.year_built || 'N/A'}`);
        console.log(`   Cash Only: ${sample.cash_only ? 'Yes' : 'No'}`);
        console.log(`   Conditions: ${sample.special_conditions.length > 0 ? sample.special_conditions.join(', ') : 'None'}`);
        console.log(`   Description: ${sample.description.substring(0, 150)}...`);
      }

      // Show listings with descriptions
      const withDescriptions = listings.filter(l => l.description.length > 50);
      console.log(`\n📋 Listings with descriptions: ${withDescriptions.length}/${listings.length}`);

      // Show cash only stats
      const cashOnlyCount = listings.filter(l => l.cash_only).length;
      console.log(`💵 Cash Only listings: ${cashOnlyCount}/${listings.length}`);

      // Show AS-IS stats
      const asIsCount = listings.filter(l => l.special_conditions.includes('AS-IS')).length;
      console.log(`🔧 AS-IS listings: ${asIsCount}/${listings.length}`);

      // Calculate statistics
      const pricesWithValues = listings.filter((l) => l.price > 0);
      if (pricesWithValues.length > 0) {
        const avgPrice =
          pricesWithValues.reduce((sum, l) => sum + l.price, 0) / pricesWithValues.length;
        const minPrice = Math.min(...pricesWithValues.map((l) => l.price));
        const maxPrice = Math.max(...pricesWithValues.map((l) => l.price));

        console.log('\n💰 Price Statistics:');
        console.log(`   Average: $${avgPrice.toLocaleString(undefined, { maximumFractionDigits: 0 })}`);
        console.log(`   Min: $${minPrice.toLocaleString()}`);
        console.log(`   Max: $${maxPrice.toLocaleString()}`);
      }
    }

    console.log('\n' + '='.repeat(60));
    console.log('✅ PHASE 1 COMPLETE');
    console.log('='.repeat(60));
    console.log('\n🔜 Next: Phase 2 - AI Distress Detector');
    console.log('   Run: npm run phase2\n');
  } catch (error) {
    console.error('\n❌ FATAL ERROR:');
    if (error instanceof Error) {
      console.error('   Message:', error.message);
      console.error('   Stack:', error.stack);
    } else {
      console.error('   Error:', error);
    }
    process.exit(1);
  }
}

// Run the main function
main();
