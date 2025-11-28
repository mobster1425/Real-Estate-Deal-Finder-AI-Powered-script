/**
 * Playwright-based scraper for hubzu.com real estate listings
 */

import { chromium, Browser, BrowserContext, Page } from 'playwright';
import { Listing } from './types';
import { SCRAPER_CONFIG } from './config';
import fs from 'fs';
import path from 'path';

/**
 * Generate a random delay between min and max milliseconds
 */
function randomDelay(minMs: number, maxMs: number): Promise<void> {
  const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Parse price string to number
 */
function parsePrice(priceStr: string): number {
  if (!priceStr) return 0;
  const cleaned = priceStr.replace(/[^0-9.]/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Main scraper class for hubzu.com using Playwright
 */
export class HubzuScraper {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  /**
   * Initialize the browser instance
   */
  async initialize(): Promise<void> {
    console.log('🚀 Initializing Playwright (Chromium)...');

    this.browser = await chromium.launch({
      headless: SCRAPER_CONFIG.headless,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-features=IsolateOrigins,site-per-process',
        '--disable-blink-features=AutomationControlled',
      ],
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1366, height: 900 },
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'en-US',
      javaScriptEnabled: true,
      bypassCSP: true,
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: {
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-CH-UA':
          '"Chromium";v="120", "Not A(Brand";v="99", "Google Chrome";v="120"',
        'Sec-CH-UA-Platform': '"macOS"',
        'Sec-CH-UA-Mobile': '?0',
      },
    });
    this.context.setDefaultTimeout(45000);

    await this.context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
      Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
      // Mock minimal plugins/chrome object to reduce automation signals
      // @ts-ignore
      window.chrome = { runtime: {} };
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'Chrome PDF Plugin' },
          { name: 'Chrome PDF Viewer' },
          { name: 'Native Client' },
        ],
      });
    });

    this.page = await this.context.newPage();
    this.attachLogging();
    // Drop noisy third-party calls that may trigger CORS/js errors and blanking
    await this.page.route(
      (url) =>
        url.hostname.includes('maps.googleapis.com') ||
        url.hostname.includes('google.com/maps') ||
        url.hostname.includes('facebook.com') ||
        url.hostname.includes('linkedin.com') ||
        url.hostname.includes('snap.licdn.com') ||
        url.hostname.includes('ads.') ||
        url.hostname.includes('bat.bing.com'),
      (route) => route.abort().catch(() => undefined)
    );

    console.log('✅ Browser initialized successfully');
  }

  /**
   * Close the browser instance
   */
  async close(): Promise<void> {
    if (this.page) {
      await this.page.close().catch(() => undefined);
      this.page = null;
    }
    if (this.context) {
      await this.context.close().catch(() => undefined);
      this.context = null;
    }
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
    console.log('✅ Browser closed');
  }

  /**
   * Save HTML and screenshot for debugging hydration issues
   */
  private async captureDebug(label: string): Promise<void> {
    if (!this.page) return;
    try {
      const dir = path.resolve(__dirname, '../data');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const htmlPath = path.join(dir, `debug-${label}.html`);
      const pngPath = path.join(dir, `debug-${label}.png`);
      const html = await this.page.content();
      fs.writeFileSync(htmlPath, html, 'utf-8');
      await this.page.screenshot({ path: pngPath, fullPage: true }).catch(() => undefined);
      console.log(`   🩺 Debug saved: ${htmlPath}, ${pngPath}`);
    } catch {
      // ignore debug failures
    }
  }

  /**
   * Normalize target URL to a listings page; defaults to California auctions when given root hubzu URL.
   */
  private resolveListingsUrl(rawUrl: string): string {
    const fallback = 'https://www.hubzu.com/ca/auctions';
    if (!rawUrl) return fallback;

    try {
      const hasProtocol = rawUrl.startsWith('http://') || rawUrl.startsWith('https://');
      const url = new URL(hasProtocol ? rawUrl : `https://${rawUrl.replace(/^\/+/, '')}`);

      if (url.hostname.includes('hubzu.com')) {
        if (!url.pathname || url.pathname === '/' || !url.pathname.includes('/auctions')) {
          url.pathname = '/ca/auctions';
        }
      }

      return url.toString().replace(/\/$/, '');
    } catch {
      return fallback;
    }
  }

  /**
   * Wait for SPA content to hydrate (listings or meaningful body text)
   */
  private async waitForHydration(timeoutMs: number = 15000): Promise<boolean> {
    if (!this.page) return false;

    try {
      await this.page.waitForFunction(
        () => {
          const root = document.querySelector('#root');
          const rootText = root?.textContent?.trim() || '';
          const hasListings =
            document.querySelectorAll('a[href*="/property/"]').length > 0 ||
            document.querySelectorAll('[class*="card"]').length > 3 ||
            document.querySelectorAll('[class*="listing"]').length > 3;
          const bodyText = document.body?.innerText || '';
          return hasListings || bodyText.trim().length > 150 || rootText.length > 100;
        },
        { timeout: timeoutMs }
      );
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Wait specifically for listing anchors to appear
   */
  private async waitForListings(timeoutMs: number = 15000): Promise<boolean> {
    if (!this.page) return false;
    try {
      await this.page.waitForSelector('a[href*="/property/"]', { timeout: timeoutMs, state: 'visible' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Attach console/error logging to surface blank-page clues
   */
  private attachLogging(): void {
    if (!this.page) return;
    this.page.on('console', (msg) => {
      const type = msg.type();
      if (['error', 'warning'].includes(type)) {
        console.log(`   🖥️ console.${type}: ${msg.text()}`);
      }
    });
    this.page.on('pageerror', (err) => {
      console.log(`   🖥️ pageerror: ${err.message}`);
    });
    this.page.on('response', (resp) => {
      if (resp.status() >= 400 && resp.url().includes('hubzu.com')) {
        console.log(`   🌐 response ${resp.status()}: ${resp.url()}`);
      }
    });
  }

  /**
   * Ensure listings remain present; reload once if they disappear mid-run
   */
  private async ensureContentAlive(label: string): Promise<boolean> {
    if (!this.page) return false;
    const alive = await this.page.evaluate(() => {
      const hasListings = document.querySelectorAll('a[href*="/property/"]').length > 0;
      const bodyText = document.body?.innerText || '';
      return hasListings && bodyText.trim().length > 50;
    });
    if (alive) return true;

    // Soft wait once more before giving up
    const waited = await this.waitForListings(6000);
    if (!waited) {
      console.log(`   ⚠️ Content missing during ${label}, skipping reload to avoid blank page.`);
      await this.captureDebug(`content-missing-${label}`);
      return false;
    }
    return true;
  }

  /**
   * Navigate to a URL with retry and hydration checks
   */
  private async navigateToUrl(url: string, waitTime: number = 3000): Promise<void> {
    if (!this.page) throw new Error('Browser not initialized');

    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);

    // First try: wait for listings
    const hydrated =
      (await this.waitForListings(20000)) ||
      (await this.waitForHydration(20000));
    if (hydrated) {
      await randomDelay(waitTime, waitTime + 2000);
      return;
    }

    // Single gentle reload if still empty
    await randomDelay(800, 1500);
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const hydratedAfterReload =
      (await this.waitForListings(15000)) ||
      (await this.waitForHydration(15000));
    if (hydratedAfterReload) {
      await randomDelay(waitTime, waitTime + 2000);
      return;
    }

    // If still blank, capture debug and throw
    await this.captureDebug('navigation-failed');
    throw new Error('Page did not hydrate (blank after navigation)');
  }

  /**
   * Extract URLs from current page
   */
  private async extractUrlsFromCurrentPage(): Promise<string[]> {
    if (!this.page) return [];

    await this.waitForHydration(12000);

    try {
      await Promise.race([
        this.page.waitForSelector('a[href*="/property/"]', { timeout: 10000 }),
        this.page.waitForSelector('[class*="property"]', { timeout: 10000 }),
        this.page.waitForSelector('[class*="listing"]', { timeout: 10000 }),
        this.page.waitForSelector('[class*="card"]', { timeout: 10000 }),
      ]);
    } catch {
      console.log('   ⚠️ Timeout waiting for property cards');
    }

    // Scroll to load lazy content
    await this.page.evaluate(async () => {
      const scrollStep = 300;
      const maxScroll = Math.min(document.body.scrollHeight, 5000);
      for (let pos = 0; pos < maxScroll; pos += scrollStep) {
        window.scrollTo(0, pos);
        await new Promise((r) => setTimeout(r, 300));
      }
      window.scrollTo(0, 0);
    });

    await randomDelay(2000, 3000);

    const pageUrls = await this.page.evaluate(() => {
      const selectors = [
        'a[href*="/property/"]',
        'a[href*="property"]',
        '[class*="property"] a',
        '[class*="listing"] a',
        '[class*="card"] a[href]',
      ];

      const allHrefs: string[] = [];
      for (const selector of selectors) {
        const links = Array.from(document.querySelectorAll(selector));
        for (const link of links) {
          const href = link.getAttribute('href');
          if (href && href.includes('property')) {
            const fullUrl = href.startsWith('http') ? href : `https://www.hubzu.com${href}`;
            allHrefs.push(fullUrl);
          }
        }
      }
      return [...new Set(allHrefs)];
    });

    if (pageUrls.length === 0) {
      const debugInfo = await this.page.evaluate(() => {
        const allLinks = Array.from(document.querySelectorAll('a[href]'));
        const sampleHrefs = allLinks.slice(0, 20).map((a) => a.getAttribute('href'));
        return {
          totalLinks: allLinks.length,
          sampleHrefs,
          bodyText: document.body.innerText.substring(0, 500),
        };
      });
      console.log(`   🔍 Debug: Found ${debugInfo.totalLinks} total links on page`);
      console.log(
        `   🔍 Sample hrefs: ${debugInfo.sampleHrefs.filter((h) => h && h.length > 1).slice(0, 5).join(', ')}`
      );
      console.log(`   🔍 Page text preview: ${debugInfo.bodyText.substring(0, 200)}...`);

      await this.page.screenshot({ path: 'data/debug-screenshot.png', fullPage: true });
      console.log(`   📸 Screenshot saved to data/debug-screenshot.png`);
    }

    return pageUrls;
  }

  /**
   * Navigate to a specific results page using pagination buttons or fallback URL
   */
  private async moveToPage(pageNum: number, baseUrl: string): Promise<boolean> {
    if (!this.page) return false;

    const priorSignature = await this.page.evaluate(() => {
      return Array.from(document.querySelectorAll('a[href*="/property/"]'))
        .slice(0, 12)
        .map((a) => a.getAttribute('href') || '')
        .join('|');
    });

    try {
      await this.page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await randomDelay(800, 1500);

      const clicked = await this.page.evaluate((targetPage) => {
        const visible = (el: Element): el is HTMLElement => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        };

        const clickFirst = (elements: Element[]): boolean => {
          for (const el of elements) {
            if (visible(el)) {
              (el as HTMLElement).click();
              return true;
            }
          }
          return false;
        };

        const nextCandidates = Array.from(
          document.querySelectorAll(
            'button[aria-label*="next" i], a[aria-label*="next" i], [data-testid*="pagination"] button, nav[aria-label*="page" i] button, nav[aria-label*="pagination" i] button, button[title*="Next" i]'
          )
        );

        const pageCandidates = Array.from(document.querySelectorAll('button, a, li, span, div')).filter(
          (el) => el.textContent?.trim() === String(targetPage)
        );

        return clickFirst(nextCandidates) || clickFirst(pageCandidates);
      }, pageNum);

      if (clicked) {
        await this.page.waitForLoadState('networkidle').catch(() => null);
        const hydrated = await this.waitForHydration(15000);
        const changed = await this.page
          .waitForFunction(
            (signature: string) => {
              const current = Array.from(document.querySelectorAll('a[href*="/property/"]'))
                .slice(0, 12)
                .map((a) => a.getAttribute('href') || '')
                .join('|');
              return current !== signature;
            },
            priorSignature,
            { timeout: 8000 }
          )
          .then(() => true)
          .catch(() => false);

        if (hydrated || changed) {
          console.log(`   ✅ Pagination moved to page ${pageNum}`);
          await randomDelay(2000, 3500);
          return true;
        }

        console.log('   ⚠️ Clicked pagination but content did not change, trying fallback URL...');
      }

      // Fallback: direct URL with correct pageNumber param used by hubzu
      const url = baseUrl.includes('pageNumber=')
        ? baseUrl.replace(/pageNumber=\d+/, `pageNumber=${pageNum}`)
        : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}pageNumber=${pageNum}`;

      // Try to open in same page and wait for listings + URL update
      await this.page.goto(url, { waitUntil: 'networkidle' });
      await this.page.waitForFunction(
        (target) => window.location.search.includes(`pageNumber=${target}`),
        pageNum,
        { timeout: 8000 }
      ).catch(() => null);

      const hydratedFallback = await this.waitForHydration(15000);
      if (hydratedFallback) {
        console.log(`   ✅ Reached page ${pageNum} via direct URL`);
        await randomDelay(2000, 3500);
        return true;
      }

      const currentUrl = this.page.url();
      console.log(`   ⚠️ Fallback navigation did not change URL (still ${currentUrl})`);

      return false;
    } catch (error) {
      console.log(`   ⚠️ Error clicking page ${pageNum}: ${error instanceof Error ? error.message : 'Unknown'}`);
      return false;
    }
  }

  /**
   * Build a page URL with the correct pageNumber param
   */
  private buildPageUrl(baseUrl: string, pageNum: number): string {
    if (baseUrl.includes('pageNumber=')) {
      return baseUrl.replace(/pageNumber=\d+/, `pageNumber=${pageNum}`);
    }
    const separator = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${separator}pageNumber=${pageNum}`;
  }

  /**
   * Collect property URLs from multiple pages
   */
  private async collectPropertyUrls(): Promise<string[]> {
    if (!this.page) return [];

    const urls: Set<string> = new Set();
    const baseUrl = this.resolveListingsUrl(SCRAPER_CONFIG.targetUrl);

    console.log(`\n📄 Navigating to ${baseUrl}...`);
    await this.navigateToUrl(baseUrl, 3000);
    await this.ensureContentAlive('post-navigation');

    for (let pageNum = 1; pageNum <= SCRAPER_CONFIG.pagesToScrape; pageNum++) {
      console.log(`\n📄 Collecting URLs from page ${pageNum}/${SCRAPER_CONFIG.pagesToScrape}...`);
      // Navigate directly to page N using pageNumber query param
      if (pageNum > 1) {
        const pageUrl = this.buildPageUrl(baseUrl, pageNum);
        console.log(`   ↪️  Direct nav to page ${pageNum}: ${pageUrl}`);
        await this.navigateToUrl(pageUrl, 2000);
      }
      await this.ensureContentAlive(`page-${pageNum}-before-scroll`);

      await this.page.evaluate(async () => {
        const scrollStep = 400;
        for (let i = 0; i < 10; i++) {
          window.scrollBy(0, scrollStep);
          await new Promise((r) => setTimeout(r, 300));
        }
      });
      await randomDelay(2000, 3000);
      await this.ensureContentAlive(`page-${pageNum}-after-scroll`);

      const pageUrls = await this.extractUrlsFromCurrentPage();
      const previousCount = urls.size;
      pageUrls.forEach((url) => urls.add(url));
      const newCount = urls.size - previousCount;

      console.log(`   Found ${pageUrls.length} links on page (${newCount} new, ${urls.size} total unique)`);

      // no click-based pagination; direct nav handled at loop start
    }

    console.log(`\n✅ Total unique property URLs collected: ${urls.size}`);
    return Array.from(urls);
  }

  /**
   * Extract full details from a single property page
   */
  private async scrapePropertyPage(url: string): Promise<Listing | null> {
    if (!this.page) return null;

    try {
      await this.navigateToUrl(url, 2000);
      await randomDelay(2000, 3000);

      const listing = await this.page.evaluate((listingUrl) => {
        const hasText = (text: string): boolean => {
          return document.body.innerText.toLowerCase().includes(text.toLowerCase());
        };

        let address = '';
        let city = '';
        let state = 'CA';
        let zip = '';

        const urlPath = listingUrl.split('/property/')[1] || '';
        if (urlPath) {
          const parts = urlPath.split('-');
          if (parts.length >= 4) {
            const lastPart = parts[parts.length - 1];
            if (/^\d{5}$/.test(lastPart)) {
              zip = lastPart;
              parts.pop();
            }

            const statePart = parts[parts.length - 1];
            if (/^[A-Z]{2}$/.test(statePart)) {
              state = statePart;
              parts.pop();
            }

            const streetSuffixes = [
              'Dr',
              'Drive',
              'St',
              'Street',
              'Ave',
              'Avenue',
              'Rd',
              'Road',
              'Ln',
              'Lane',
              'Blvd',
              'Way',
              'Ct',
              'Court',
              'Pl',
              'Place',
              'Circle',
              'Cir',
            ];
            let streetEndIdx = -1;

            for (let i = 1; i < parts.length; i++) {
              if (streetSuffixes.some((s) => parts[i].toLowerCase() === s.toLowerCase())) {
                streetEndIdx = i;
                break;
              }
            }

            if (streetEndIdx > 0 && streetEndIdx < parts.length - 1) {
              const streetParts = parts.slice(1, streetEndIdx + 1);
              const cityParts = parts.slice(streetEndIdx + 1);

              address = streetParts.join(' ');
              city = cityParts.join(' ');
            } else {
              parts.shift();
              if (parts.length >= 2) {
                city = parts.pop() || '';
                address = parts.join(' ');
              }
            }
          }
        }

        const fullText = document.body.innerText;
        const addressPattern =
          /\n(\d+[A-Za-z]?\s+[A-Z\s]+(?:AVE|ST|DR|RD|LN|BLVD|WAY|CT|PL|CIRCLE|CIR|DRIVE|STREET|AVENUE|ROAD|LANE|BOULEVARD|COURT|PLACE))\n/i;
        const pageAddressMatch = fullText.match(addressPattern);
        if (pageAddressMatch && pageAddressMatch[1]) {
          address = pageAddressMatch[1].trim();
        }

        const cityStateZipPattern = /([A-Za-z\s]+),\s*([A-Z]{2})\s*(\d{5})/;
        const cityStateZipMatch = fullText.match(cityStateZipPattern);
        if (cityStateZipMatch) {
          if (!city) city = cityStateZipMatch[1].trim();
          state = cityStateZipMatch[2];
          if (!zip) zip = cityStateZipMatch[3];
        }

        let price = 0;
        let reservePrice: number | null = null;

        const priceMatches = fullText.match(/\$[\d,]+/g);
        if (priceMatches && priceMatches.length > 0) {
          const firstPrice = priceMatches[0];
          if (firstPrice) {
            price = parseInt(firstPrice.replace(/[^0-9]/g, ''), 10) || 0;
          }
        }

        const reserveMatch = fullText.match(/Reserve\s*Price[:\s]*\$?([\d,]+)/i);
        if (reserveMatch) {
          reservePrice = parseInt(reserveMatch[1].replace(/[^0-9]/g, ''), 10) || null;
        }

        let beds: number | null = null;
        let baths: number | null = null;
        let sqft: number | null = null;
        let lotSize: string | null = null;
        let yearBuilt: number | null = null;
        let propertyType = 'Residential';
        let county = '';

        const bedsMatch = fullText.match(/Beds[:\s]*(\d+)/i) || fullText.match(/(\d+)\s*Beds/i);
        if (bedsMatch) beds = parseInt(bedsMatch[1], 10);

        const bathsMatch = fullText.match(/(?:Full\s*)?Baths?[:\s]*([\d.]+)/i) || fullText.match(/([\d.]+)\s*Baths?/i);
        if (bathsMatch) baths = parseFloat(bathsMatch[1]);

        const sizeMatch = fullText.match(/Size[:\s]*([\d,]+)\s*Sq/i) || fullText.match(/([\d,]+)\s*Square\s*Feet/i);
        if (sizeMatch) sqft = parseInt(sizeMatch[1].replace(/,/g, ''), 10);

        const lotMatch = fullText.match(/Lot\s*Size[:\s]*([\d,]+)\s*Sq/i);
        if (lotMatch) lotSize = `${lotMatch[1]} Sq. Ft.`;

        const yearMatch = fullText.match(/Year\s*Built[:\s]*(\d{4})/i);
        if (yearMatch) yearBuilt = parseInt(yearMatch[1], 10);

        const typeMatch = fullText.match(/Property\s*Type[:\s]*([A-Za-z\s]+?)(?:\n|Sub)/i);
        if (typeMatch) propertyType = typeMatch[1].trim();

        const countyMatch = fullText.match(/County[:\s]*([A-Z\s]+?)(?:\n|Property)/i);
        if (countyMatch) county = countyMatch[1].trim();

        let description = '';
        const descEl = document.querySelector('[class*="description"], [class*="Description"]');
        if (descEl) {
          const descSection = descEl.closest('section, div');
          if (descSection) {
            const paragraphs = descSection.querySelectorAll('p');
            if (paragraphs.length > 0) {
              description = Array.from(paragraphs)
                .map((p) => p.textContent?.trim())
                .filter(Boolean)
                .join(' ');
            }
          }
          if (!description) {
            description = descEl.textContent?.trim() || '';
          }
        }

        if (!description) {
          const descMatch = fullText.match(/Description\s*\n+([^\n]+(?:\n[^\n]+)*?)(?:\n\s*\n|Landlord|Property Details)/i);
          if (descMatch) {
            description = descMatch[1].trim();
          }
        }

        const cashOnly = hasText('Cash Only') || hasText('CASH ONLY');
        const specialConditions: string[] = [];

        if (hasText('AS-IS') || hasText('As-Is')) specialConditions.push('AS-IS');
        if (hasText('REO')) specialConditions.push('REO');
        if (hasText('Foreclosure')) specialConditions.push('Foreclosure');
        if (hasText('Bank Owned')) specialConditions.push('Bank Owned');
        if (hasText('Special Servicing')) specialConditions.push('Special Servicing Conditions');
        if (hasText('No Buyers Premium')) specialConditions.push('No Buyers Premium');
        if (hasText('Bid review required')) specialConditions.push('Bid Review Required');

        let imageUrl = '';
        const img = document.querySelector('img[src*="hubzu.com"], img[src*="property"], [class*="gallery"] img');
        if (img) {
          imageUrl = img.getAttribute('src') || '';
        }

        return {
          address: address || 'Address not available',
          city: city || '',
          state: state || 'CA',
          zip: zip || '',
          county: county || '',
          price,
          reserve_price: reservePrice,
          beds,
          baths,
          sqft,
          lot_size: lotSize,
          year_built: yearBuilt,
          property_type: propertyType,
          description: description || 'No description available',
          cash_only: cashOnly,
          special_conditions: specialConditions,
          image_url: imageUrl,
          listing_url: listingUrl,
          scraped_at: new Date().toISOString(),
        };
      }, url);

      return listing;
    } catch (error) {
      console.log(`   ⚠️ Error scraping ${url}: ${error instanceof Error ? error.message : 'Unknown'}`);
      return null;
    }
  }

  /**
   * Main scraping method
   */
  async scrapeListings(): Promise<Listing[]> {
    const listings: Listing[] = [];

    try {
      await this.initialize();

      console.log(`\n🎯 Starting hubzu.com scraper (Playwright)`);
      console.log(`   Pages to scan: ${SCRAPER_CONFIG.pagesToScrape}`);

      console.log('\n📋 Step 1: Collecting property URLs from search results...');
      const propertyUrls = await this.collectPropertyUrls();

      if (propertyUrls.length === 0) {
        console.log('⚠️ No property URLs found');
        return listings;
      }

      console.log(`\n✅ Found ${propertyUrls.length} unique property URLs`);

      console.log('\n📋 Step 2: Scraping individual property pages...\n');

      for (let i = 0; i < propertyUrls.length; i++) {
        const url = propertyUrls[i];
        const progress = `[${i + 1}/${propertyUrls.length}]`;

        console.log(`${progress} Scraping: ${url.split('/').pop()?.substring(0, 50)}...`);

        const listing = await this.scrapePropertyPage(url);

        if (listing) {
          listings.push(listing);
          console.log(
            `   ✅ $${listing.price.toLocaleString()} | ${listing.beds || '?'} bed | ${
              listing.baths || '?'
            } bath | ${listing.address.substring(0, 30)}`
          );
        } else {
          console.log(`   ❌ Failed to extract data`);
        }

        if (i < propertyUrls.length - 1) {
          await randomDelay(SCRAPER_CONFIG.minDelayMs, SCRAPER_CONFIG.maxDelayMs);
        }
      }

      console.log(`\n🎉 Scraping complete! Total listings: ${listings.length}`);
    } catch (error) {
      console.error(`\n❌ Scraping failed:`, error instanceof Error ? error.message : error);
      throw error;
    } finally {
      await this.close();
    }

    return listings;
  }
}
