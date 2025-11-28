/**
 * Phase 2 & 3 Runner: AI Analysis
 * Analyzes listings for distress signals and property condition
 */

import fs from 'fs';
import {
  validateConfig,
  RAW_LISTINGS_PATH,
  ANALYZED_LISTINGS_PATH,
} from './config';
import { Listing, DistressAnalysisResult, ConditionAnalysisResult } from './types';
import { analyzeDistress, analyzeCondition } from './ai-analyzer';

interface AnalyzedListing extends Listing {
  distress: DistressAnalysisResult;
  condition: ConditionAnalysisResult;
}

/**
 * Load raw listings from JSON file
 */
function loadListings(): Listing[] {
  if (!fs.existsSync(RAW_LISTINGS_PATH)) {
    throw new Error(`❌ Raw listings not found at ${RAW_LISTINGS_PATH}. Run Phase 1 first.`);
  }

  const content = fs.readFileSync(RAW_LISTINGS_PATH, 'utf-8');
  return JSON.parse(content) as Listing[];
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
 * Main function - runs Phase 2 & 3 analysis
 */
async function main(): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('🏠 AI-POWERED REAL ESTATE DEAL FINDER');
  console.log('📌 Phase 2 & 3: AI Analysis (Gemini 2.5 Flash)');
  console.log('='.repeat(60) + '\n');

  try {
    // Validate configuration
    validateConfig(2);

    // Load raw listings
    console.log('\n📂 Loading raw listings...');
    const listings = loadListings();
    console.log(`   Found ${listings.length} listings to analyze`);

    // Analyze each listing
    console.log('\n🤖 Starting AI analysis...\n');
    const analyzedListings: AnalyzedListing[] = [];

    for (let i = 0; i < listings.length; i++) {
      const listing = listings[i];
      const progress = `[${i + 1}/${listings.length}]`;

      console.log(`${progress} 📍 ${listing.address.substring(0, 50)}...`);

      try {
        // Phase 2: Distress Analysis (NLP)
        console.log(`   🔍 Analyzing description for distress signals...`);
        const distress = await analyzeDistress(listing.description);
        console.log(`   ✅ Distress Score: ${distress.distress_score}/10`);

        if (distress.keywords_found.length > 0) {
          console.log(`   📝 Keywords: ${distress.keywords_found.join(', ')}`);
        }

        await delay(500);

        // Phase 3: Condition Analysis (Vision)
        console.log(`   🖼️  Analyzing property image...`);
        const condition = await analyzeCondition(listing.image_url);
        console.log(`   ✅ Condition: ${condition.condition} (Reno cost: ${condition.renovation_cost_level})`);

        analyzedListings.push({
          ...listing,
          distress,
          condition,
        });

        await delay(500);
      } catch (error) {
        console.log(`   ⚠️ Analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`);

        // Add with default values
        analyzedListings.push({
          ...listing,
          distress: {
            distress_score: 5,
            keywords_found: [],
            reasoning: 'Analysis failed',
          },
          condition: {
            condition: 'Dated',
            renovation_cost_level: 'Medium',
            reasoning: 'Analysis failed',
          },
        });
      }

      console.log(''); // Empty line between listings
    }

    // Save analyzed listings
    saveAnalyzedListings(analyzedListings);

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 AI ANALYSIS SUMMARY');
    console.log('='.repeat(60));
    console.log(`   Total analyzed: ${analyzedListings.length}`);

    // Distress statistics
    const highDistress = analyzedListings.filter((l) => l.distress.distress_score >= 7).length;
    const mediumDistress = analyzedListings.filter((l) => l.distress.distress_score >= 4 && l.distress.distress_score < 7).length;
    const lowDistress = analyzedListings.filter((l) => l.distress.distress_score < 4).length;

    console.log('\n🔥 Distress Levels:');
    console.log(`   High (7-10):   ${highDistress} listings`);
    console.log(`   Medium (4-6):  ${mediumDistress} listings`);
    console.log(`   Low (1-3):     ${lowDistress} listings`);

    // Condition statistics
    const modern = analyzedListings.filter((l) => l.condition.condition === 'Modern').length;
    const dated = analyzedListings.filter((l) => l.condition.condition === 'Dated').length;
    const needsReno = analyzedListings.filter((l) => l.condition.condition === 'Needs Renovation').length;

    console.log('\n🏗️  Property Conditions:');
    console.log(`   Modern:            ${modern} listings`);
    console.log(`   Dated:             ${dated} listings`);
    console.log(`   Needs Renovation:  ${needsReno} listings`);

    // Top distressed properties
    const topDistressed = analyzedListings
      .sort((a, b) => b.distress.distress_score - a.distress.distress_score)
      .slice(0, 5);

    console.log('\n🎯 Top 5 Most Distressed Properties:');
    topDistressed.forEach((listing, idx) => {
      console.log(`   ${idx + 1}. Score: ${listing.distress.distress_score}/10 - ${listing.address.substring(0, 40)}...`);
      console.log(`      Price: $${listing.price.toLocaleString()} | ${listing.condition.condition}`);
    });

    console.log('\n' + '='.repeat(60));
    console.log('✅ PHASE 2 & 3 COMPLETE');
    console.log('='.repeat(60));
    console.log('\n🔜 Next: Phase 4 - Scoring & CSV Export');
    console.log('   Run: npm run phase4\n');
  } catch (error) {
    console.error('\n❌ FATAL ERROR:');
    if (error instanceof Error) {
      console.error('   Message:', error.message);
      console.error('   Stack:', error.stack);
    } else {
      console.error('   Raw error:', error);
    }
    process.exit(1);
  }
}

// Run the main function
main();
