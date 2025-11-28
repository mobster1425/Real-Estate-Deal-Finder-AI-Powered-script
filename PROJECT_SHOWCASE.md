# AI-Powered Real Estate Deal Finder

## Project Overview

Built a production-ready **Node.js/TypeScript automation tool** that scrapes real estate auction listings and uses **AI (Google Gemini)** to analyze properties for investment potential. The system identifies distressed properties, assesses condition from photos, and scores deals to help real estate investors find prime opportunities.

**Output:** A prioritized CSV file of investment-ready properties with AI-generated insights.

---

## Tech Stack

| Technology | Purpose |
|------------|---------|
| **Node.js 18+** | Runtime environment |
| **TypeScript** | Strict typing, interfaces, type safety |
| **Playwright** | Headless browser automation, web scraping |
| **Google Gemini 2.5 Flash** | AI/LLM for NLP and Vision analysis |
| **Zod** | Runtime schema validation for AI responses |
| **csv-writer** | CSV export generation |
| **dotenv** | Environment variable management |

---

## Key Features

### 1. Intelligent Web Scraping
- Automated scraping of real estate auction sites (Hubzu.com)
- Handles JavaScript-rendered SPAs with Playwright
- Pagination support (configurable page count)
- Stealth mode with randomized delays to avoid bot detection
- Extracts: address, price, beds/baths/sqft, description, images, auction conditions

### 2. AI Distress Detection (NLP)
- Analyzes listing descriptions using Gemini LLM
- Detects distress signals: foreclosure, REO, AS-IS, cash-only, probate, estate sales
- Scores seller motivation (1-10 scale)
- Extracts keywords and provides reasoning
- Batch processing for API efficiency (10 listings per call)

### 3. AI Condition Assessment (Vision)
- Analyzes property photos using Gemini Vision
- Classifies condition: **Modern** (turnkey), **Dated**, or **Needs Renovation**
- Estimates renovation costs: **Low** ($5K-$20K), **Medium** ($20K-$75K), **High** ($75K+)
- Identifies visual indicators: roof condition, finishes, damage, landscaping

### 4. Deal Scoring & Export
- Proprietary scoring algorithm combining distress + condition
- Normalizes scores to 0-100 scale
- Filters prime investment opportunities (Score > 70)
- Exports to CSV with all relevant data points

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Phase 1: Scraper                         │
│  Playwright → Hubzu.com → Extract Listings → raw_listings.json  │
└─────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                   Phase 2: Distress Detector                    │
│  Gemini NLP → Analyze Descriptions → Distress Score (1-10)      │
└─────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                  Phase 3: Condition Estimator                   │
│  Gemini Vision → Analyze Photos → Condition + Renovation Cost   │
└─────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Phase 4: Scoring & Export                    │
│  Calculate Deal Score → Filter Top Deals → CSV Export           │
└─────────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
real-estate-deal-finder/
├── src/
│   ├── config.ts          # Environment config, API keys, paths
│   ├── types.ts           # TypeScript interfaces
│   ├── scraper.ts         # Playwright web scraping logic
│   ├── ai-analyzer.ts     # Gemini AI integration (NLP + Vision)
│   ├── index.ts           # Phase 1 entry point
│   ├── phase2.ts          # Distress analysis orchestration
│   ├── phase3.ts          # Condition analysis orchestration
│   └── phase4.ts          # Scoring and CSV export
├── data/
│   ├── raw_listings.json              # Scraped listings
│   ├── analyzed_listings.json         # With distress analysis
│   ├── condition_analyzed_listings.json # With condition analysis
│   └── prime_investment_deals.csv     # Final output
├── .env                   # API keys (not committed)
├── package.json
├── tsconfig.json
└── progress.md            # Development progress tracker
```

---

## Sample Output

### CSV Export (prime_investment_deals.csv)

| DEAL_SCORE | ADDRESS | PRICE | DISTRESS_SCORE | CONDITION | RENOVATION_COST |
|------------|---------|-------|----------------|-----------|-----------------|
| 92.3 | 117 N Orange Ave, Rialto, CA | $344,760 | 9 | Needs Renovation | High |
| 84.6 | 43975 Auberry Rd, Auberry, CA | $331,500 | 8 | Needs Renovation | Medium |
| 76.9 | 362 Revilo Drive, Redding, CA | $253,980 | 7 | Needs Renovation | Medium |

### AI Analysis Example

**Distress Detection Output:**
```json
{
  "distress_score": 9,
  "keywords_found": ["foreclosure", "REO", "AS-IS", "cash-only", "bank-owned"],
  "reasoning": "Bank-owned REO with AS-IS condition and cash-only requirement indicates highly motivated seller."
}
```

**Condition Assessment Output:**
```json
{
  "condition": "Needs Renovation",
  "renovation_cost_level": "High",
  "reasoning": "Dated exterior with overgrown landscaping, visible roof wear, and older windows suggest significant updates needed."
}
```

---

## Scoring Algorithm

```
Raw Score = (Distress_Score × 5) + (Needs Renovation ? 20 : 0)
Normalized Score = ((Raw Score - 5) / 65) × 100

Score Range: 0-100
Filter Threshold: > 70 (prime deals only)
```

**Score Interpretation:**
- **90-100:** Excellent opportunity - highly distressed, needs work
- **70-89:** Good opportunity - strong distress signals
- **50-69:** Moderate potential
- **0-49:** Lower priority

---

## Technical Highlights

- **Robust Error Handling:** Retry mechanisms with exponential backoff for network failures
- **Rate Limiting:** Configurable delays between API calls to avoid throttling
- **Batch Processing:** Efficient API usage by batching multiple listings per call
- **Type Safety:** Full TypeScript with strict mode, Zod validation for AI responses
- **Modular Design:** Separate phases can run independently, intermediate results saved
- **Progress Tracking:** Built-in progress.md for development checkpoints

---

## Skills Demonstrated

- **Web Scraping & Automation** (Playwright, headless browsers)
- **AI/LLM Integration** (Google Gemini, prompt engineering)
- **Computer Vision** (Image analysis for property assessment)
- **TypeScript/Node.js** (Strict typing, async/await, error handling)
- **Data Processing** (JSON manipulation, CSV export)
- **API Design** (Rate limiting, retry logic, batch processing)

---

## Results

- **44 properties scraped** from California auctions
- **27 prime deals identified** (Score > 70)
- **Automated analysis** replacing hours of manual review
- **Actionable insights** for real estate investors

---

*Built with Node.js, TypeScript, Playwright, and Google Gemini AI*
