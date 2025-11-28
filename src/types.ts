/**
 * Core TypeScript interfaces for the Real Estate Scraper
 */

/**
 * Raw listing data scraped from the target website
 */
export interface Listing {
  // Basic info
  address: string;
  city: string;
  state: string;
  zip: string;
  county: string;

  // Pricing
  price: number;
  reserve_price: number | null;

  // Property details
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  lot_size: string | null;
  year_built: number | null;
  property_type: string;

  // Full description (critical for distress analysis)
  description: string;

  // Auction details
  cash_only: boolean;
  special_conditions: string[];

  // URLs
  image_url: string;
  listing_url: string;

  // Metadata
  scraped_at: string;
}

/**
 * AI analysis result for distress detection (Phase 2)
 */
export interface DistressAnalysisResult {
  distress_score: number; // 1-10
  keywords_found: string[];
  reasoning: string;
}

/**
 * AI analysis result for condition assessment (Phase 3)
 */
export interface ConditionAnalysisResult {
  condition: 'Modern' | 'Dated' | 'Needs Renovation';
  renovation_cost_level: 'Low' | 'Medium' | 'High';
  reasoning: string;
}

/**
 * Combined AI analysis results
 */
export interface AIResult {
  distress: DistressAnalysisResult;
  condition: ConditionAnalysisResult;
}

/**
 * Final scored listing ready for export
 */
export interface ScoredListing extends Listing {
  distress_score: number;
  distress_keywords: string[];
  condition: string;
  renovation_cost: string;
  deal_score: number;
}

