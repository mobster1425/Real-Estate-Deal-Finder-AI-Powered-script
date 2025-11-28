/**
 * Phase 4: Scoring & Export
 * Calculates Deal Score based on distress and condition analysis
 * Filters top deals and exports to CSV
 */

import fs from 'fs';
import { createObjectCsvWriter } from 'csv-writer';
import { CONDITION_ANALYZED_PATH, CSV_OUTPUT_PATH } from './config';
import { Listing, DistressAnalysisResult, ConditionAnalysisResult, ScoredListing } from './types';

/**
 * Listing with both distress and condition analysis (from Phase 3)
 */
interface ConditionAnalyzedListing extends Listing {
  distress_analysis: DistressAnalysisResult;
  condition_analysis: ConditionAnalysisResult;
}

/**
 * Load condition-analyzed listings from Phase 3
 */
function loadConditionAnalyzedListings(): ConditionAnalyzedListing[] {
  if (!fs.existsSync(CONDITION_ANALYZED_PATH)) {
    throw new Error(`❌ Condition-analyzed listings file not found: ${CONDITION_ANALYZED_PATH}\n   Run Phase 3 first: npm run phase3`);
  }

  const content = fs.readFileSync(CONDITION_ANALYZED_PATH, 'utf-8');
  const listings = JSON.parse(content) as ConditionAnalyzedListing[];

  console.log(`✅ Loaded ${listings.length} condition-analyzed listings from ${CONDITION_ANALYZED_PATH}`);
  return listings;
}

/**
 * Calculate Deal Score based on PRD formula:
 * Score = (Distress_Score * 5) + (Condition == 'Needs Renovation' ? 20 : 0)
 * Normalized to 0-100
 *
 * Raw score range: 5 (min: distress 1, no reno) to 70 (max: distress 10, needs reno)
 * Normalized: ((raw - 5) / 65) * 100
 */
function calculateDealScore(listing: ConditionAnalyzedListing): number {
  const distressScore = listing.distress_analysis.distress_score;
  const needsRenovation = listing.condition_analysis.condition === 'Needs Renovation';

  // Raw score calculation per PRD
  const rawScore = (distressScore * 5) + (needsRenovation ? 20 : 0);

  // Normalize to 0-100
  // Raw range: 5 to 70, so we map to 0-100
  const normalizedScore = ((rawScore - 5) / 65) * 100;

  return Math.round(normalizedScore * 10) / 10; // Round to 1 decimal
}

/**
 * Convert analyzed listing to scored listing for export
 */
function toScoredListing(listing: ConditionAnalyzedListing, dealScore: number): ScoredListing {
  return {
    ...listing,
    distress_score: listing.distress_analysis.distress_score,
    distress_keywords: listing.distress_analysis.keywords_found,
    condition: listing.condition_analysis.condition,
    renovation_cost: listing.condition_analysis.renovation_cost_level,
    deal_score: dealScore,
  };
}

/**
 * Export scored listings to CSV
 */
async function exportToCsv(listings: ScoredListing[]): Promise<void> {
  const csvWriter = createObjectCsvWriter({
    path: CSV_OUTPUT_PATH,
    header: [
      { id: 'deal_score', title: 'DEAL_SCORE' },
      { id: 'address', title: 'ADDRESS' },
      { id: 'city', title: 'CITY' },
      { id: 'state', title: 'STATE' },
      { id: 'zip', title: 'ZIP' },
      { id: 'price', title: 'PRICE' },
      { id: 'beds', title: 'BEDS' },
      { id: 'baths', title: 'BATHS' },
      { id: 'sqft', title: 'SQFT' },
      { id: 'year_built', title: 'YEAR_BUILT' },
      { id: 'distress_score', title: 'DISTRESS_SCORE' },
      { id: 'distress_keywords', title: 'DISTRESS_KEYWORDS' },
      { id: 'condition', title: 'CONDITION' },
      { id: 'renovation_cost', title: 'RENOVATION_COST' },
      { id: 'listing_url', title: 'LISTING_URL' },
    ],
  });

  // Format data for CSV
  const records = listings.map((listing) => ({
    deal_score: listing.deal_score,
    address: listing.address,
    city: listing.city,
    state: listing.state,
    zip: listing.zip,
    price: listing.price,
    beds: listing.beds ?? 'N/A',
    baths: listing.baths ?? 'N/A',
    sqft: listing.sqft ?? 'N/A',
    year_built: listing.year_built ?? 'N/A',
    distress_score: listing.distress_score,
    distress_keywords: listing.distress_keywords.join('; '),
    condition: listing.condition,
    renovation_cost: listing.renovation_cost,
    listing_url: listing.listing_url,
  }));

  await csvWriter.writeRecords(records);
  console.log(`✅ Exported ${listings.length} prime deals to ${CSV_OUTPUT_PATH}`);
}

/**
 * Main function - orchestrates scoring and export
 */
async function main(): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('🏠 AI-POWERED REAL ESTATE DEAL FINDER');
  console.log('📌 Phase 4: Scoring & Export');
  console.log('='.repeat(60) + '\n');

  try {
    // Load condition-analyzed listings from Phase 3
    const listings = loadConditionAnalyzedListings();

    if (listings.length === 0) {
      console.log('⚠️ No listings to score. Run Phase 3 first.');
      return;
    }

    console.log('\n🧮 Calculating Deal Scores...');
    console.log('   Formula: Score = (Distress_Score * 5) + (Needs Renovation ? 20 : 0)');
    console.log('   Normalized to 0-100 scale\n');

    // Calculate scores for all listings
    const scoredListings: ScoredListing[] = listings.map((listing) => {
      const dealScore = calculateDealScore(listing);
      return toScoredListing(listing, dealScore);
    });

    // Sort by deal score (highest first)
    scoredListings.sort((a, b) => b.deal_score - a.deal_score);

    // Show score distribution
    console.log('📊 Score Distribution:');
    const ranges = [
      { label: '90-100 (Excellent)', min: 90, max: 100 },
      { label: '80-89 (Very Good)', min: 80, max: 89 },
      { label: '70-79 (Good)', min: 70, max: 79 },
      { label: '50-69 (Moderate)', min: 50, max: 69 },
      { label: '0-49 (Low)', min: 0, max: 49 },
    ];

    for (const range of ranges) {
      const count = scoredListings.filter((l) => l.deal_score >= range.min && l.deal_score <= range.max).length;
      const bar = '█'.repeat(Math.ceil(count / 2));
      console.log(`   ${range.label}: ${count} ${bar}`);
    }

    // Filter for prime deals (Score > 70)
    const SCORE_THRESHOLD = 70;
    const primeDeals = scoredListings.filter((l) => l.deal_score > SCORE_THRESHOLD);

    console.log(`\n🎯 Prime Investment Deals (Score > ${SCORE_THRESHOLD}): ${primeDeals.length} listings`);

    if (primeDeals.length === 0) {
      console.log('   ⚠️ No listings meet the threshold. Exporting top 20 instead...');
      const top20 = scoredListings.slice(0, 20);
      await exportToCsv(top20);

      console.log('\n📋 Top 20 Deals (by score):');
      top20.slice(0, 10).forEach((listing, idx) => {
        console.log(`   ${idx + 1}. Score: ${listing.deal_score} | $${listing.price.toLocaleString()} | ${listing.address}`);
        console.log(`      Distress: ${listing.distress_score}/10 | Condition: ${listing.condition} | Reno: ${listing.renovation_cost}`);
      });
    } else {
      // Export prime deals
      await exportToCsv(primeDeals);

      console.log('\n📋 Top Prime Deals:');
      primeDeals.slice(0, 10).forEach((listing, idx) => {
        console.log(`   ${idx + 1}. Score: ${listing.deal_score} | $${listing.price.toLocaleString()} | ${listing.address}`);
        console.log(`      Distress: ${listing.distress_score}/10 | Condition: ${listing.condition} | Reno: ${listing.renovation_cost}`);
      });
    }

    // Summary statistics
    const avgScore = scoredListings.reduce((sum, l) => sum + l.deal_score, 0) / scoredListings.length;
    const maxScore = Math.max(...scoredListings.map((l) => l.deal_score));
    const minScore = Math.min(...scoredListings.map((l) => l.deal_score));

    console.log('\n' + '='.repeat(60));
    console.log('📊 PHASE 4 SUMMARY');
    console.log('='.repeat(60));
    console.log(`   Total listings scored: ${scoredListings.length}`);
    console.log(`   Prime deals (>${SCORE_THRESHOLD}): ${primeDeals.length}`);
    console.log(`   Score range: ${minScore} - ${maxScore}`);
    console.log(`   Average score: ${avgScore.toFixed(1)}`);
    console.log(`   Output file: ${CSV_OUTPUT_PATH}`);

    // Price analysis of prime deals
    if (primeDeals.length > 0) {
      const avgPrice = primeDeals.reduce((sum, l) => sum + l.price, 0) / primeDeals.length;
      const minPrice = Math.min(...primeDeals.map((l) => l.price));
      const maxPrice = Math.max(...primeDeals.map((l) => l.price));

      console.log('\n💰 Prime Deals Price Analysis:');
      console.log(`   Min: $${minPrice.toLocaleString()}`);
      console.log(`   Max: $${maxPrice.toLocaleString()}`);
      console.log(`   Avg: $${avgPrice.toLocaleString()}`);
    }

    console.log('\n' + '='.repeat(60));
    console.log('✅ ALL PHASES COMPLETE!');
    console.log('='.repeat(60));
    console.log(`\n🎉 Your prime investment deals are ready: ${CSV_OUTPUT_PATH}`);
    console.log('   Open the CSV file in Excel or Google Sheets to analyze.\n');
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
