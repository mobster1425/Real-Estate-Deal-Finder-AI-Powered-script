/**
 * AI Analyzer module using Google Gemini 2.5 Flash
 * Phase 2: Distress Detection (NLP)
 * Phase 3: Condition Assessment (Vision)
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { z } from 'zod';
import { GOOGLE_API_KEY, AI_CONFIG } from './config';
import { DistressAnalysisResult, ConditionAnalysisResult } from './types';

// Initialize Google Generative AI
const genAI = new GoogleGenerativeAI(GOOGLE_API_KEY);

// Zod schemas for validation
const DistressResponseSchema = z.object({
  distress_score: z.number().min(1).max(10),
  keywords_found: z.array(z.string()),
  reasoning: z.string(),
});

// Schema for batch distress analysis (array of results)
const BatchDistressResponseSchema = z.array(
  z.object({
    listing_index: z.number(),
    distress_score: z.number().min(1).max(10),
    keywords_found: z.array(z.string()),
    reasoning: z.string(),
  })
);

const ConditionResponseSchema = z.object({
  condition: z.enum(['Modern', 'Dated', 'Needs Renovation']),
  renovation_cost_level: z.enum(['Low', 'Medium', 'High']),
  reasoning: z.string(),
});

/**
 * Delay helper for rate limiting
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry wrapper with exponential backoff
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  operationName: string
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.log(`   ⚠️ ${operationName} failed (attempt ${attempt}/${maxRetries}): ${lastError.message}`);

      if (attempt < maxRetries) {
        const backoffMs = Math.min(1000 * Math.pow(2, attempt), 10000);
        console.log(`   🔄 Retrying in ${backoffMs}ms...`);
        await delay(backoffMs);
      }
    }
  }

  throw lastError || new Error(`${operationName} failed after ${maxRetries} attempts`);
}

/**
 * Listing data structure for distress analysis
 */
interface ListingInput {
  address: string;
  city: string;
  state: string;
  price: number;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  property_type: string;
  description: string;
  cash_only: boolean;
  special_conditions: string[];
  reserve_price: number | null;
}

/**
 * Phase 2: Analyze listing for distress signals (single listing)
 * Uses Gemini to detect keywords indicating seller motivation
 * Now accepts full listing object to leverage structured data
 */
export async function analyzeDistress(listing: ListingInput | string): Promise<DistressAnalysisResult> {
  const model = genAI.getGenerativeModel({ model: AI_CONFIG.model });

  // Handle legacy string input (just description)
  const listingData: ListingInput = typeof listing === 'string'
    ? {
        address: 'Unknown',
        city: 'Unknown',
        state: 'Unknown',
        price: 0,
        beds: null,
        baths: null,
        sqft: null,
        year_built: null,
        property_type: 'Unknown',
        description: listing,
        cash_only: false,
        special_conditions: [],
        reserve_price: null,
      }
    : listing;

  const systemPrompt = `You are a real estate investment analyst evaluating auction listings for DISTRESS SIGNALS that indicate motivated sellers and potential deals.

YOUR TASK: Analyze the provided listing data and score the seller's distress level (1-10).

SCORING FRAMEWORK:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SCORE 9-10 (Highly Distressed - Urgent Sale):
  • Multiple strong indicators: REO + AS-IS + Cash Only
  • Explicit distress language: "must sell", "urgent", "price reduced"
  • Probate, divorce, or estate sale mentioned
  • Fire/water damage, structural issues noted
  • Very low price relative to market (>30% below)
  • Bank-owned foreclosure with AS-IS condition

SCORE 7-8 (Moderately Distressed - Good Opportunity):
  • Foreclosure OR REO present
  • AS-IS sale condition
  • Cash only requirement
  • Property needs work/TLC/handyman special
  • Older property (pre-1970) with no updates mentioned
  • Vacant property or land

SCORE 5-6 (Standard Auction - Baseline):
  • Standard auction listing without explicit distress signals
  • Marketing language is positive but property is at auction
  • No specific distress indicators but bank-involved sale

SCORE 3-4 (Low Distress - Less Opportunity):
  • Well-maintained, updated property at auction
  • Recent construction (post-2000)
  • Turnkey condition mentioned
  • Strong positive descriptions with no distress hints

SCORE 1-2 (Minimal Distress):
  • Luxury property, investment sale, or 1031 exchange
  • No signs of forced sale
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

IMPORTANT - Analyze ALL provided fields:
• special_conditions: Direct distress indicators (REO, AS-IS, Foreclosure, Bank Owned)
• cash_only: True = +1 to score (limits buyer pool, signals urgency)
• year_built: Older = higher potential for needed repairs
• description: Look for distress language AND condition hints
• price vs sqft: Unusually low $/sqft signals distress

KEYWORDS TO EXTRACT (include all that apply):
auction, foreclosure, REO, bank-owned, AS-IS, cash-only, fixer, needs-work,
TLC, handyman, motivated, urgent, must-sell, price-reduced, probate, estate,
divorce, damage, fire, water, structural, vacant, abandoned, deferred-maintenance,
short-sale, tax-lien, investor-special, below-market

OUTPUT FORMAT (JSON only, no markdown):
{
  "distress_score": <number 1-10>,
  "keywords_found": ["keyword1", "keyword2", ...],
  "reasoning": "<20 words max explaining score>"
}`;

  // Format the listing data for analysis
  const listingText = `LISTING DATA:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Address: ${listingData.address}, ${listingData.city}, ${listingData.state}
Price: $${listingData.price.toLocaleString()}${listingData.reserve_price ? ` (Reserve: $${listingData.reserve_price.toLocaleString()})` : ''}
Property: ${listingData.beds || '?'} bed | ${listingData.baths || '?'} bath | ${listingData.sqft ? listingData.sqft.toLocaleString() + ' sqft' : 'sqft unknown'}
Year Built: ${listingData.year_built || 'Unknown'}
Type: ${listingData.property_type}
Cash Only: ${listingData.cash_only ? 'YES' : 'No'}
Special Conditions: ${listingData.special_conditions.length > 0 ? listingData.special_conditions.join(', ') : 'None listed'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DESCRIPTION:
${listingData.description}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;

  const result = await withRetry(
    async () => {
      const response = await model.generateContent([
        systemPrompt,
        listingText,
      ]);

      const text = response.response.text().trim();

      // Try to extract JSON from the response
      let jsonStr = text;

      // Remove markdown code blocks if present
      if (text.includes('```json')) {
        jsonStr = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      } else if (text.includes('```')) {
        jsonStr = text.replace(/```\n?/g, '').trim();
      }

      const parsed = JSON.parse(jsonStr);
      return DistressResponseSchema.parse(parsed);
    },
    AI_CONFIG.maxRetries,
    'Distress analysis'
  );

  return result;
}

/**
 * Batch listing input structure
 */
interface BatchListingInput {
  index: number;
  address: string;
  city: string;
  state: string;
  price: number;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  year_built: number | null;
  property_type: string;
  description: string;
  cash_only: boolean;
  special_conditions: string[];
  reserve_price: number | null;
}

/**
 * Phase 2: Batch analyze multiple listings for distress signals
 * Processes up to 10 listings in a single API call for efficiency
 * Now accepts full listing objects to leverage structured data
 */
export async function analyzeDistressBatch(
  listings: Array<BatchListingInput | { index: number; description: string }>
): Promise<DistressAnalysisResult[]> {
  const model = genAI.getGenerativeModel({ model: AI_CONFIG.model });

  // Format each listing with all available data
  const listingsText = listings
    .map((l) => {
      // Check if this is a full listing or legacy format
      if ('address' in l && 'special_conditions' in l) {
        const listing = l as BatchListingInput;
        return `[Listing ${listing.index}]
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Address: ${listing.address}, ${listing.city}, ${listing.state}
Price: $${listing.price.toLocaleString()}${listing.reserve_price ? ` (Reserve: $${listing.reserve_price.toLocaleString()})` : ''}
Property: ${listing.beds || '?'} bed | ${listing.baths || '?'} bath | ${listing.sqft ? listing.sqft.toLocaleString() + ' sqft' : 'sqft unknown'}
Year Built: ${listing.year_built || 'Unknown'}
Cash Only: ${listing.cash_only ? 'YES' : 'No'}
Special Conditions: ${listing.special_conditions.length > 0 ? listing.special_conditions.join(', ') : 'None'}
Description: ${listing.description}`;
      } else {
        // Legacy format - just description
        return `[Listing ${l.index}]:\n${l.description}`;
      }
    })
    .join('\n\n');

  const systemPrompt = `You are a real estate investment analyst evaluating BATCH auction listings for DISTRESS SIGNALS.

SCORING FRAMEWORK (1-10):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SCORE 9-10 (Highly Distressed):
  • Multiple strong indicators: REO + AS-IS + Cash Only
  • Explicit distress: "must sell", "urgent", "price reduced"
  • Probate, divorce, estate sale, fire/water damage
  • Bank-owned foreclosure with AS-IS condition

SCORE 7-8 (Moderately Distressed):
  • Foreclosure OR REO present
  • AS-IS condition + Cash only
  • Property needs work/TLC/handyman
  • Older property (pre-1970), vacant land

SCORE 5-6 (Standard Auction):
  • Auction without explicit distress signals
  • Positive marketing language but bank-involved

SCORE 3-4 (Low Distress):
  • Well-maintained, updated property
  • Recent construction (post-2000), turnkey

SCORE 1-2 (Minimal Distress):
  • Luxury property, no forced sale signs
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

KEY SIGNALS TO WEIGHT:
• special_conditions with REO/AS-IS/Foreclosure = +2-3 points
• cash_only = YES = +1 point
• year_built before 1970 = +1 point
• Low price + AS-IS = high distress

KEYWORDS TO EXTRACT:
auction, foreclosure, REO, bank-owned, AS-IS, cash-only, fixer, needs-work,
TLC, handyman, motivated, urgent, must-sell, probate, estate, divorce,
damage, vacant, abandoned, investor-special, below-market

OUTPUT: JSON array only (no markdown, no code fences):
[
  {
    "listing_index": <number>,
    "distress_score": <1-10>,
    "keywords_found": ["keyword1", "keyword2"],
    "reasoning": "<15 words max>"
  }
]`;

  const result = await withRetry(
    async () => {
      const response = await model.generateContent([
        systemPrompt,
        `LISTINGS TO ANALYZE:\n\n${listingsText}`,
      ]);

      const text = response.response.text().trim();

      // Try to extract JSON from the response
      let jsonStr = text;

      // Remove markdown code blocks if present
      if (text.includes('```json')) {
        jsonStr = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      } else if (text.includes('```')) {
        jsonStr = text.replace(/```\n?/g, '').trim();
      }

      const parsed = JSON.parse(jsonStr);
      const validated = BatchDistressResponseSchema.parse(parsed);

      // Convert to DistressAnalysisResult array
      return validated.map((item) => ({
        distress_score: item.distress_score,
        keywords_found: item.keywords_found,
        reasoning: item.reasoning,
      }));
    },
    AI_CONFIG.maxRetries,
    'Batch distress analysis'
  );

  return result;
}

/**
 * Check if an image URL is valid (not a placeholder)
 */
export function isValidImageUrl(imageUrl: string): boolean {
  if (!imageUrl || imageUrl.trim() === '') return false;
  // Skip placeholder images
  if (imageUrl.startsWith('/assets/')) return false;
  if (imageUrl.includes('placeholder')) return false;
  if (imageUrl.includes('noImage')) return false;
  // Must be a full URL
  return imageUrl.startsWith('http://') || imageUrl.startsWith('https://');
}

/**
 * Phase 3: Analyze property image for condition assessment
 * Uses Gemini Vision to classify property condition
 */
export async function analyzeCondition(imageUrl: string): Promise<ConditionAnalysisResult> {
  // Skip if no valid image URL
  if (!isValidImageUrl(imageUrl)) {
    return {
      condition: 'Dated',
      renovation_cost_level: 'Medium',
      reasoning: 'No valid image available - defaulting to moderate assessment',
    };
  }

  const model = genAI.getGenerativeModel({ model: AI_CONFIG.model });

  const systemPrompt = `You are an expert real estate appraiser and renovation contractor assessing property condition from photos.

YOUR TASK: Analyze this property image and assess its condition for investment purposes.

CONDITION CLASSIFICATION:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"Modern" - Move-in Ready (Turnkey):
  • Contemporary finishes (granite/quartz counters, stainless appliances)
  • Updated flooring (hardwood, modern tile, quality LVP)
  • Fresh paint, good lighting fixtures
  • Well-maintained landscaping
  • No visible deferred maintenance

"Dated" - Functional but Outdated:
  • Original/older finishes (laminate counters, older cabinets)
  • Older flooring (carpet, vinyl, older tile)
  • Worn but functional fixtures
  • Minor cosmetic wear (scuffs, faded paint)
  • Livable but needs updating to maximize value

"Needs Renovation" - Significant Work Required:
  • Visible damage (water stains, holes, broken fixtures)
  • Very old/deteriorated finishes
  • Overgrown/neglected exterior
  • Structural concerns visible
  • Signs of vacancy/abandonment
  • Missing features (no appliances, exposed wiring/plumbing)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

RENOVATION COST ESTIMATION:
• "Low" ($5K-$20K): Paint, minor repairs, cosmetic touch-ups, basic landscaping
• "Medium" ($20K-$75K): Kitchen/bath refresh, flooring, fixtures, moderate updates
• "High" ($75K+): Full gut renovation, structural work, major systems replacement

WHAT TO LOOK FOR:
• Exterior: Roof condition, siding, landscaping, driveway, curb appeal
• Interior: Flooring, walls, fixtures, appliances, overall cleanliness
• Red flags: Water damage, mold, structural cracks, outdated electrical panels

OUTPUT FORMAT (JSON only, no markdown):
{
  "condition": "Modern" | "Dated" | "Needs Renovation",
  "renovation_cost_level": "Low" | "Medium" | "High",
  "reasoning": "<25 words max describing what you observed>"
}`;

  const result = await withRetry(
    async () => {
      // Fetch the image and convert to base64
      const imageResponse = await fetch(imageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Failed to fetch image: ${imageResponse.status}`);
      }

      const imageBuffer = await imageResponse.arrayBuffer();
      const base64Image = Buffer.from(imageBuffer).toString('base64');

      // Determine mime type from URL or default to jpeg
      let mimeType = 'image/jpeg';
      if (imageUrl.toLowerCase().includes('.png')) {
        mimeType = 'image/png';
      } else if (imageUrl.toLowerCase().includes('.webp')) {
        mimeType = 'image/webp';
      }

      const response = await model.generateContent([
        systemPrompt,
        {
          inlineData: {
            data: base64Image,
            mimeType,
          },
        },
      ]);

      const text = response.response.text().trim();

      // Try to extract JSON from the response
      let jsonStr = text;

      // Remove markdown code blocks if present
      if (text.includes('```json')) {
        jsonStr = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      } else if (text.includes('```')) {
        jsonStr = text.replace(/```\n?/g, '').trim();
      }

      const parsed = JSON.parse(jsonStr);
      return ConditionResponseSchema.parse(parsed);
    },
    AI_CONFIG.maxRetries,
    'Condition analysis'
  );

  return result;
}

/**
 * Analyze a batch of listings with rate limiting
 */
export async function analyzeBatch(
  listings: Array<{ description: string; image_url: string }>,
  onProgress?: (current: number, total: number) => void
): Promise<Array<{ distress: DistressAnalysisResult; condition: ConditionAnalysisResult }>> {
  const results: Array<{ distress: DistressAnalysisResult; condition: ConditionAnalysisResult }> = [];

  for (let i = 0; i < listings.length; i++) {
    const listing = listings[i];

    if (onProgress) {
      onProgress(i + 1, listings.length);
    }

    try {
      // Analyze distress (NLP)
      const distress = await analyzeDistress(listing.description);
      await delay(AI_CONFIG.delayBetweenRequests);

      // Analyze condition (Vision)
      const condition = await analyzeCondition(listing.image_url);
      await delay(AI_CONFIG.delayBetweenRequests);

      results.push({ distress, condition });
    } catch (error) {
      console.log(`   ⚠️ Failed to analyze listing ${i + 1}: ${error instanceof Error ? error.message : 'Unknown error'}`);

      // Add default values on failure
      results.push({
        distress: {
          distress_score: 5,
          keywords_found: [],
          reasoning: 'Analysis failed - using default score',
        },
        condition: {
          condition: 'Dated',
          renovation_cost_level: 'Medium',
          reasoning: 'Analysis failed - using default assessment',
        },
      });
    }
  }

  return results;
}
