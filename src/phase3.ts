/**
 * Phase 3: AI Condition Estimator (Vision)
 * Analyzes property images using Gemini Vision to assess condition
 * Processes listings with valid images and adds condition_analysis
 */

import fs from 'fs';
import { validateConfig, ANALYZED_LISTINGS_PATH, CONDITION_ANALYZED_PATH, AI_CONFIG } from './config';
import { analyzeCondition, isValidImageUrl } from './ai-analyzer';
import { Listing, DistressAnalysisResult, ConditionAnalysisResult } from './types';

/**
 * Listing with distress analysis from Phase 2
 */
interface AnalyzedListing extends Listing {
  distress_analysis: DistressAnalysisResult;
}

/**
 * Listing with both distress and condition analysis
 */
interface ConditionAnalyzedListing extends AnalyzedListing {
  condition_analysis: ConditionAnalysisResult;
}

/**
 * Load analyzed listings from Phase 2
 */
function loadAnalyzedListings(): AnalyzedListing[] {
  if (!fs.existsSync(ANALYZED_LISTINGS_PATH)) {
    throw new Error(`❌ Analyzed listings file not found: ${ANALYZED_LISTINGS_PATH}\n   Run Phase 2 first: npm run phase2`);
  }

  const content = fs.readFileSync(ANALYZED_LISTINGS_PATH, 'utf-8');
  const listings = JSON.parse(content) as AnalyzedListing[];

  console.log(`✅ Loaded ${listings.length} analyzed listings from ${ANALYZED_LISTINGS_PATH}`);
  return listings;
}

/**
 * Save condition-analyzed listings to JSON file
 */
function saveConditionAnalyzedListings(listings: ConditionAnalyzedListing[]): void {
  const jsonContent = JSON.stringify(listings, null, 2);
  fs.writeFileSync(CONDITION_ANALYZED_PATH, jsonContent, 'utf-8');
  console.log(`✅ Saved ${listings.length} condition-analyzed listings to ${CONDITION_ANALYZED_PATH}`);
}

/**
 * Delay helper
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Process listings with concurrency limit
 */
async function processWithConcurrency<T, R>(
  items: T[],
  processor: (item: T, index: number) => Promise<R>,
  concurrencyLimit: number,
  onProgress?: (completed: number, total: number) => void
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let completedCount = 0;
  let currentIndex = 0;

  async function processNext(): Promise<void> {
    while (currentIndex < items.length) {
      const index = currentIndex++;
      const item = items[index];

      try {
        results[index] = await processor(item, index);
      } catch (error) {
        throw error;
      }

      completedCount++;
      if (onProgress) {
        onProgress(completedCount, items.length);
      }
    }
  }

  // Start concurrent workers
  const workers: Promise<void>[] = [];
  for (let i = 0; i < Math.min(concurrencyLimit, items.length); i++) {
    workers.push(processNext());
  }

  await Promise.all(workers);
  return results;
}

/**
 * Main function - orchestrates the condition analysis
 */
async function main(): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('🏠 AI-POWERED REAL ESTATE DEAL FINDER');
  console.log('📌 Phase 3: AI Condition Estimator (Vision)');
  console.log('='.repeat(60) + '\n');

  try {
    // Validate configuration
    validateConfig(3);

    // Load analyzed listings from Phase 2
    const analyzedListings = loadAnalyzedListings();

    if (analyzedListings.length === 0) {
      console.log('⚠️ No listings to analyze. Run Phase 2 first.');
      return;
    }

    // Count listings with valid images
    const listingsWithImages = analyzedListings.filter((l) => isValidImageUrl(l.image_url));
    const listingsWithoutImages = analyzedListings.length - listingsWithImages.length;

    console.log(`\n📸 Image Analysis Summary:`);
    console.log(`   Total listings: ${analyzedListings.length}`);
    console.log(`   With valid images: ${listingsWithImages.length}`);
    console.log(`   Without valid images: ${listingsWithoutImages} (will use default assessment)`);

    console.log(`\n🤖 Analyzing property images using ${AI_CONFIG.model}...`);
    console.log(`   Concurrency limit: ${AI_CONFIG.concurrencyLimit}`);
    console.log(`   Delay between requests: ${AI_CONFIG.delayBetweenRequests}ms\n`);

    const conditionAnalyzedListings: ConditionAnalyzedListing[] = [];
    let successCount = 0;
    let skipCount = 0;
    let failCount = 0;

    // Process each listing
    for (let i = 0; i < analyzedListings.length; i++) {
      const listing = analyzedListings[i];
      const hasValidImage = isValidImageUrl(listing.image_url);

      // Log progress
      const progressPct = Math.round(((i + 1) / analyzedListings.length) * 100);
      process.stdout.write(`\r📊 Progress: ${i + 1}/${analyzedListings.length} (${progressPct}%) `);

      try {
        if (!hasValidImage) {
          // Skip - use default assessment
          conditionAnalyzedListings.push({
            ...listing,
            condition_analysis: {
              condition: 'Dated',
              renovation_cost_level: 'Medium',
              reasoning: 'No valid image available - defaulting to moderate assessment',
            },
          });
          skipCount++;
          continue;
        }

        // Analyze the image
        const conditionResult = await analyzeCondition(listing.image_url);

        conditionAnalyzedListings.push({
          ...listing,
          condition_analysis: conditionResult,
        });

        // Log result
        const conditionEmoji =
          conditionResult.condition === 'Needs Renovation' ? '🔴' :
          conditionResult.condition === 'Dated' ? '🟡' : '🟢';

        console.log(`\n   ${conditionEmoji} [${i + 1}] ${conditionResult.condition} | ${conditionResult.renovation_cost_level} cost | ${listing.address.substring(0, 25)}...`);

        successCount++;

        // Rate limiting delay
        if (i < analyzedListings.length - 1 && hasValidImage) {
          await delay(AI_CONFIG.delayBetweenRequests);
        }
      } catch (error) {
        console.log(`\n   ❌ [${i + 1}] Failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        failCount++;

        // Add with default assessment on failure
        conditionAnalyzedListings.push({
          ...listing,
          condition_analysis: {
            condition: 'Dated',
            renovation_cost_level: 'Medium',
            reasoning: 'Image analysis failed - using default assessment',
          },
        });
      }
    }

    console.log('\n'); // Clear progress line

    // Save results
    saveConditionAnalyzedListings(conditionAnalyzedListings);

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 PHASE 3 SUMMARY');
    console.log('='.repeat(60));
    console.log(`   Total listings processed: ${conditionAnalyzedListings.length}`);
    console.log(`   Successfully analyzed: ${successCount}`);
    console.log(`   Skipped (no image): ${skipCount}`);
    console.log(`   Failed (using defaults): ${failCount}`);
    console.log(`   Output file: ${CONDITION_ANALYZED_PATH}`);

    // Condition distribution
    const modern = conditionAnalyzedListings.filter((l) => l.condition_analysis.condition === 'Modern');
    const dated = conditionAnalyzedListings.filter((l) => l.condition_analysis.condition === 'Dated');
    const needsReno = conditionAnalyzedListings.filter((l) => l.condition_analysis.condition === 'Needs Renovation');

    console.log('\n📈 Condition Distribution:');
    console.log(`   🟢 Modern (Turnkey): ${modern.length} listings`);
    console.log(`   🟡 Dated: ${dated.length} listings`);
    console.log(`   🔴 Needs Renovation: ${needsReno.length} listings`);

    // Renovation cost distribution
    const lowCost = conditionAnalyzedListings.filter((l) => l.condition_analysis.renovation_cost_level === 'Low');
    const medCost = conditionAnalyzedListings.filter((l) => l.condition_analysis.renovation_cost_level === 'Medium');
    const highCost = conditionAnalyzedListings.filter((l) => l.condition_analysis.renovation_cost_level === 'High');

    console.log('\n💰 Renovation Cost Distribution:');
    console.log(`   Low ($5K-$20K): ${lowCost.length} listings`);
    console.log(`   Medium ($20K-$75K): ${medCost.length} listings`);
    console.log(`   High ($75K+): ${highCost.length} listings`);

    // Show top renovation opportunities (high distress + needs renovation)
    const topOpportunities = conditionAnalyzedListings
      .filter((l) => l.distress_analysis.distress_score >= 7 && l.condition_analysis.condition === 'Needs Renovation')
      .sort((a, b) => b.distress_analysis.distress_score - a.distress_analysis.distress_score);

    if (topOpportunities.length > 0) {
      console.log('\n🎯 Top Renovation Opportunities (High Distress + Needs Work):');
      topOpportunities.slice(0, 5).forEach((listing, idx) => {
        console.log(`   ${idx + 1}. ${listing.address}`);
        console.log(`      Price: $${listing.price.toLocaleString()} | Distress: ${listing.distress_analysis.distress_score}/10`);
        console.log(`      Condition: ${listing.condition_analysis.condition} | Reno Cost: ${listing.condition_analysis.renovation_cost_level}`);
      });
    }

    console.log('\n' + '='.repeat(60));
    console.log('✅ PHASE 3 COMPLETE');
    console.log('='.repeat(60));
    console.log('\n🔜 Next: Phase 4 - Scoring & Export');
    console.log('   Run: npm run phase4\n');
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
