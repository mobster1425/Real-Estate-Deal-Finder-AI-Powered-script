/**
 * Phase 2: AI Distress Detector
 * Analyzes listing descriptions for distress signals using Gemini 2.5 Flash
 * Uses batch processing (10 listings per API call) for efficiency
 */

import fs from 'fs';
import { validateConfig, RAW_LISTINGS_PATH, ANALYZED_LISTINGS_PATH, AI_CONFIG } from './config';
import { analyzeDistressBatch } from './ai-analyzer';
import { Listing, DistressAnalysisResult } from './types';

const BATCH_SIZE = 10; // Process 10 listings per API call

interface AnalyzedListing extends Listing {
  distress_analysis: DistressAnalysisResult;
}

/**
 * Load raw listings from JSON file
 */
function loadRawListings(): Listing[] {
  if (!fs.existsSync(RAW_LISTINGS_PATH)) {
    throw new Error(`❌ Raw listings file not found: ${RAW_LISTINGS_PATH}\n   Run Phase 1 first: npm run phase1`);
  }

  const content = fs.readFileSync(RAW_LISTINGS_PATH, 'utf-8');
  const listings = JSON.parse(content) as Listing[];

  console.log(`✅ Loaded ${listings.length} listings from ${RAW_LISTINGS_PATH}`);
  return listings;
}

/**
 * Save analyzed listings to JSON file
 */
function saveAnalyzedListings(listings: AnalyzedListing[]): void {
  const jsonContent = JSON.stringify(listings, null, 2);
  fs.writeFileSync(ANALYZED_LISTINGS_PATH, jsonContent, 'utf-8');
  console.log(`✅ Saved ${listings.length} analyzed listings to ${ANALYZED_LISTINGS_PATH}`);
}

/**
 * Delay helper
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Build batch input from listing - now passes full structured data
 */
function buildBatchInput(listing: Listing, index: number) {
  return {
    index,
    address: listing.address || 'Unknown',
    city: listing.city || 'Unknown',
    state: listing.state || 'Unknown',
    price: listing.price,
    beds: listing.beds,
    baths: listing.baths,
    sqft: listing.sqft,
    year_built: listing.year_built,
    property_type: listing.property_type || 'Unknown',
    description: listing.description || 'No description available',
    cash_only: listing.cash_only || false,
    special_conditions: listing.special_conditions || [],
    reserve_price: listing.reserve_price,
  };
}

/**
 * Main function - orchestrates the distress analysis with batch processing
 */
async function main(): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('🏠 AI-POWERED REAL ESTATE DEAL FINDER');
  console.log('📌 Phase 2: AI Distress Detector (NLP)');
  console.log('='.repeat(60) + '\n');

  try {
    // Validate configuration
    validateConfig(2);

    // Load raw listings
    const rawListings = loadRawListings();

    if (rawListings.length === 0) {
      console.log('⚠️ No listings to analyze. Run Phase 1 first.');
      return;
    }

    const totalBatches = Math.ceil(rawListings.length / BATCH_SIZE);
    console.log(`\n🤖 Analyzing ${rawListings.length} listings for distress signals...`);
    console.log(`   Using model: ${AI_CONFIG.model}`);
    console.log(`   Batch size: ${BATCH_SIZE} listings per API call`);
    console.log(`   Total batches: ${totalBatches}\n`);

    const analyzedListings: AnalyzedListing[] = [];
    let successCount = 0;
    let failCount = 0;

    // Process listings in batches
    for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
      const startIdx = batchIndex * BATCH_SIZE;
      const endIdx = Math.min(startIdx + BATCH_SIZE, rawListings.length);
      const batchListings = rawListings.slice(startIdx, endIdx);

      console.log(`📦 Batch ${batchIndex + 1}/${totalBatches} - Processing listings ${startIdx + 1}-${endIdx}...`);

      try {
        // Prepare batch for analysis - passing full structured data
        const batchInput = batchListings.map((listing, i) =>
          buildBatchInput(listing, startIdx + i + 1)
        );

        // Call batch analysis
        const batchResults = await analyzeDistressBatch(batchInput);

        // Match results to listings
        for (let i = 0; i < batchListings.length; i++) {
          const listing = batchListings[i];
          const result = batchResults[i] || {
            distress_score: 5,
            keywords_found: [],
            reasoning: 'No result returned for this listing',
          };

          analyzedListings.push({
            ...listing,
            distress_analysis: result,
          });

          // Log individual result
          const scoreEmoji = result.distress_score >= 7 ? '🔴' :
                            result.distress_score >= 4 ? '🟡' : '🟢';
          console.log(`   ${scoreEmoji} [${startIdx + i + 1}] Score: ${result.distress_score}/10 | ${listing.address.substring(0, 30)}...`);
        }

        successCount += batchListings.length;
      } catch (error) {
        console.log(`   ❌ Batch failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        failCount += batchListings.length;

        // Add listings with default distress analysis on batch failure
        for (const listing of batchListings) {
          analyzedListings.push({
            ...listing,
            distress_analysis: {
              distress_score: 5,
              keywords_found: [],
              reasoning: 'Batch analysis failed - using default score',
            },
          });
        }
      }

      // Rate limiting delay between batches
      if (batchIndex < totalBatches - 1) {
        console.log(`   ⏳ Waiting before next batch...`);
        await delay(AI_CONFIG.delayBetweenRequests);
      }
    }

    // Save results
    saveAnalyzedListings(analyzedListings);

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 PHASE 2 SUMMARY');
    console.log('='.repeat(60));
    console.log(`   Total listings analyzed: ${analyzedListings.length}`);
    console.log(`   Successful: ${successCount}`);
    console.log(`   Failed (using defaults): ${failCount}`);
    console.log(`   API calls made: ${totalBatches}`);
    console.log(`   Output file: ${ANALYZED_LISTINGS_PATH}`);

    // Distress score distribution
    const highDistress = analyzedListings.filter((l) => l.distress_analysis.distress_score >= 7);
    const mediumDistress = analyzedListings.filter((l) => l.distress_analysis.distress_score >= 4 && l.distress_analysis.distress_score < 7);
    const lowDistress = analyzedListings.filter((l) => l.distress_analysis.distress_score < 4);

    console.log('\n📈 Distress Score Distribution:');
    console.log(`   🔴 High (7-10): ${highDistress.length} listings`);
    console.log(`   🟡 Medium (4-6): ${mediumDistress.length} listings`);
    console.log(`   🟢 Low (1-3): ${lowDistress.length} listings`);

    // Show top distressed properties
    if (highDistress.length > 0) {
      console.log('\n🎯 Top Distressed Properties:');
      const sortedHigh = highDistress.sort((a, b) => b.distress_analysis.distress_score - a.distress_analysis.distress_score);
      sortedHigh.slice(0, 5).forEach((listing, idx) => {
        console.log(`   ${idx + 1}. Score ${listing.distress_analysis.distress_score}/10 - ${listing.address}`);
        console.log(`      Price: $${listing.price.toLocaleString()}`);
        console.log(`      Keywords: ${listing.distress_analysis.keywords_found.join(', ') || 'auction indicators'}`);
      });
    }

    // Calculate average distress score
    const avgScore = analyzedListings.reduce((sum, l) => sum + l.distress_analysis.distress_score, 0) / analyzedListings.length;
    console.log(`\n💯 Average Distress Score: ${avgScore.toFixed(1)}/10`);

    console.log('\n' + '='.repeat(60));
    console.log('✅ PHASE 2 COMPLETE');
    console.log('='.repeat(60));
    console.log('\n🔜 Next: Phase 3 - AI Condition Estimator (Vision)');
    console.log('   Run: npm run phase3\n');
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
