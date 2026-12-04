import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import GithubSlugger from 'github-slugger';

const root = process.cwd();
const articlesDir = path.join(root, 'src/content/articles');
const pagesDir = path.join(root, 'src/pages');
const pillarsFile = path.join(root, 'src/data/pillars.ts');
const glossaryFile = path.join(root, 'src/data/glossary.ts');
const checkDist = process.argv.includes('--dist');

const pillars = [...fs.readFileSync(pillarsFile, 'utf8').matchAll(/id:\s*'([^']+)'/g)].map((match) => match[1]);
const glossaryIds = [...fs.readFileSync(glossaryFile, 'utf8').matchAll(/id:\s*'([^']+)'/g)].map((match) => match[1]);

const banned = [
  ['guaranteed', /\bguaranteed\b/i],
  ['to the moon', /to the moon/i],
  ['get rich', /get rich/i],
  ['100x', /\b100x\b/i],
  ['risk-free', /risk-free/i],
  ['risk free', /risk free/i],
  ['act now', /\bact now\b/i],
  ['limited time', /limited time/i],
  ['last chance', /last chance/i],
  ["don't miss out", /don'?t miss out/i],
  ["before it's too late", /before it'?s too late/i],
];

const requiredKeys = [
  'title',
  'description',
  'slug',
  'pillar',
  'tags',
  'publishDate',
  'updatedDate',
  'sources',
  'readingLevel',
  'keyTakeaways',
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function isRealDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function rawFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? match[1] : '';
}

function rawDate(frontmatter, key) {
  const match = frontmatter.match(new RegExp(`^${key}:\\s*["']?(\\d{4}-\\d{2}-\\d{2})["']?\\s*$`, 'm'));
  return match ? match[1] : null;
}

function normalizeUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1);
    return url.toString();
  } catch {
    return value;
  }
}

function hasInlineLink(text) {
  return /\[[^\]]+\]\([^)\s]+\)/.test(text) || /<a\s[^>]*href=/.test(text);
}

function sectionsOf(body) {
  const parts = body.split(/^## /m);
  const sections = [{ heading: '(introduction)', content: parts[0] ?? '' }];
  for (const part of parts.slice(1)) {
    const [headingLine, ...rest] = part.split('\n');
    sections.push({ heading: headingLine.trim(), content: rest.join('\n') });
  }
  return sections;
}

function scanText(label, text, errors) {
  if (typeof text !== 'string') return;
  for (const [name, pattern] of banned) {
    if (pattern.test(text)) errors.push(`${label} contains banned phrase "${name}"`);
  }
  if (/lorem ipsum|REPLACE_ME|\bTODO\b/i.test(text)) {
    errors.push(`${label} still contains a placeholder`);
  }
}

function extractHttpUrls(body) {
  const urls = new Set();
  for (const match of body.matchAll(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)) urls.add(match[1]);
  for (const match of body.matchAll(/href\s*=\s*["'](https?:\/\/[^"']+)["']/g)) urls.add(match[1]);
  for (const match of body.matchAll(/<(https?:\/\/[^>\s]+)>/g)) urls.add(match[1]);
  return [...urls];
}

function extractInternal(body) {
  const urls = [];
  for (const match of body.matchAll(/\[[^\]]*\]\((\/[^)\s]+)\)/g)) urls.push(match[1]);
  for (const match of body.matchAll(/(?:href|src)\s*=\s*["'](\/[^"']+)["']/g)) urls.push(match[1]);
  return urls;
}

function answerText(content) {
  const cleaned = content.replace(/import\s+.+from\s+['"].+['"];?/g, '');
  const lines = [];
  for (const line of cleaned.split('\n')) {
    if (!line.trim()) {
      if (lines.length) break;
      continue;
    }
    lines.push(line.trim());
  }
  return lines.join(' ');
}

function figureAlts(body) {
  const alts = [];
  for (const match of body.matchAll(/\balt=["']([^"']+)["']/g)) alts.push(match[1]);
  for (const match of body.matchAll(/!\[([^\]]*)\]\([^)]+\)/g)) alts.push(match[1]);
  return alts;
}

const genericAlt = /^(image|photo|picture|illustration|diagram|graphic|hero)$/i;

const disclosureBits = ['financial interest', 'never require buying anything', 'paper backup'];

function newsletterProviderName() {
  const match = readSiteSource().match(/export const newsletter = \{[^}]*provider: '([^']*)'/);
  return match ? match[1] : '';
}

function readSiteSource() {
  return fs.readFileSync(path.join(root, 'src/data/site.ts'), 'utf8');
}

function safetyKitDisclosureText() {
  const match = readSiteSource().match(/export const safetyKitDisclosure =\s*'([^']*)'/);
  return match ? match[1] : '';
}

function safetyKitAmazonUrl() {
  const match = readSiteSource().match(/const safetyKitAmazonUrl: string = '([^']*)'/);
  return match ? match[1] : '';
}

function safetyKitPreorderUrl() {
  const match = readSiteSource().match(/const safetyKitPreorderUrl = '([^']*)'/);
  return match ? match[1] : '';
}

function safetyKitPrice() {
  const match = readSiteSource().match(/const safetyKitPrice = (\d+(?:\.\d+)?);/);
  return match ? match[1] : '';
}

function disclosureProblems() {
  const disclosure = safetyKitDisclosureText();
  const problems = [];
  if (!disclosure) problems.push('safetyKitDisclosure must be a single-quoted string in src/data/site.ts');
  for (const bit of disclosureBits) {
    if (!disclosure.toLowerCase().includes(bit.toLowerCase())) {
      problems.push(`safetyKitDisclosure is missing "${bit}"`);
    }
  }
  return problems;
}

function amazonTagFromSite() {
  const match = readSiteSource().match(/const amazonAssociateTag: string = '([^']*)'/);
  return match ? match[1] : '';
}

// Products that compete with the Safety Kit never get an Amazon link.
const amazonBlockedTerms = /seed|steel|metal|plate|capsule|backup|back-up|titanium|cryptosteel|billfodl/i;
// Dec 4, 2026: Goddess Rogenie approved affiliate links on news and scam guides too.
const amazonNewsPillars = new Set();
const walletPillars = new Set(['wallets-and-security', 'buying-and-apps', 'scams-and-safety', 'trending-explained', 'crypto-basics']);

function approvedWalletAsins() {
  const block = readSiteSource().match(/approvedProducts:\s*\[([\s\S]*?)\]/);
  if (!block) return new Set();
  return new Set(
    [...block[1].matchAll(/asin:\s*'([A-Z0-9]{10})'[^}]*kind:\s*'hardware-wallet'/g)].map((match) => match[1]),
  );
}
const maxAmazonLinks = 3;

function amazonProblems(data, body, options = {}) {
  const errors = [];
  const rawAmazon = /https?:\/\/(?:[a-z0-9-]+\.)*(?:amazon\.[a-z.]+|amzn\.(?:to|com))\b/i;
  if (rawAmazon.test(body) || (Array.isArray(data.sources) && data.sources.some((source) => rawAmazon.test(String(source?.url ?? ''))))) {
    errors.push('raw Amazon URL found; use <AmazonLink asin="..." title="..." kind="book" /> instead');
  }
  const picks = [...body.matchAll(/<WalletPicks\b/g)];
  if (picks.length) {
    if (picks.length > 1) errors.push('use <WalletPicks /> at most once per article');
    const tagValue = options.amazonTag ?? amazonTagFromSite();
    if (!/^[a-z0-9][a-z0-9-]*-2\d$/.test(tagValue)) errors.push('article uses <WalletPicks /> but amazonAssociateTag is not set');
    if (!walletPillars.has(data.pillar)) errors.push('<WalletPicks /> is not allowed in this pillar');
    const note = body.search(/^## A note on advice\s*$/m);
    if (note !== -1 && picks[0].index > note) errors.push('<WalletPicks /> must not appear in "A note on advice"');
    const before = body.slice(Math.max(0, picks[0].index - 1200), picks[0].index);
    if (!/https:\/\/[^)\s"']*(ledger\.com|trezor\.io|tangem\.com|dcentwallet\.com)[^)\s"']*/.test(before)) {
      errors.push("cite a wallet maker's own buying guidance in the paragraph right before <WalletPicks />");
    }
    const cta = body.search(/<SafetyKitCTA\b/);
    if (cta !== -1 && Math.abs(cta - picks[0].index) < 400) errors.push('keep <WalletPicks /> away from the Safety Kit callout');
  }
  const tags = [...body.matchAll(/<AmazonLink\b([^>]*)\/?>/g)];
  if (!tags.length) return errors;
  const tag = options.amazonTag ?? amazonTagFromSite();
  if (!/^[a-z0-9][a-z0-9-]*-2\d$/.test(tag)) {
    errors.push('article uses <AmazonLink /> but amazonAssociateTag in src/data/site.ts is not set');
  }
  if (amazonNewsPillars.has(data.pillar)) {
    errors.push(`<AmazonLink /> is not allowed in the ${data.pillar} pillar (no links on news or fear articles)`);
  }
  if (tags.length > maxAmazonLinks) errors.push(`too many Amazon links (${tags.length}); the limit is ${maxAmazonLinks}`);
  const disclosure = body.search(/<AffiliateDisclosure\b[^>]*subject=["']Amazon["']/);
  if (disclosure === -1) errors.push('article uses <AmazonLink /> without <AffiliateDisclosure subject="Amazon" />');
  else if (disclosure > tags[0].index) errors.push('<AffiliateDisclosure subject="Amazon" /> must come before the first <AmazonLink />');
  const noteHeading = body.search(/^## A note on advice\s*$/m);
  for (const match of tags) {
    const attrs = match[1];
    const asin = attrs.match(/asin=["']([^"']*)["']/)?.[1] ?? '';
    const title = attrs.match(/title=["']([^"']*)["']/)?.[1] ?? '';
    const kind = attrs.match(/kind=["']([^"']*)["']/)?.[1] ?? '';
    if (!/^[A-Z0-9]{10}$/.test(asin)) errors.push(`AmazonLink asin "${asin}" must be a 10-character ASIN`);
    if (!title.trim()) errors.push('AmazonLink needs a title');
    if (kind === 'hardware-wallet') {
      if (!approvedWalletAsins().has(asin)) errors.push(`AmazonLink asin "${asin}" is not in amazon.approvedProducts`);
      if (!walletPillars.has(data.pillar)) {
        errors.push('hardware-wallet Amazon links are not allowed in this pillar');
      }
    } else if (kind !== 'book') {
      errors.push(`AmazonLink kind "${kind}" is not allowed; use "book" or "hardware-wallet"`);
    }
    if (amazonBlockedTerms.test(title)) {
      errors.push(`AmazonLink "${title}" looks like a seed backup product; those never get Amazon links`);
    }
    if (noteHeading !== -1 && match.index > noteHeading) errors.push('AmazonLink must not appear in "A note on advice"');
  }
  if (tags.some((match) => /kind=["']hardware-wallet["']/.test(match[1])) && !/<AffiliateDisclosure\b[^>]*\bwallets\b/.test(body)) {
    errors.push('hardware-wallet Amazon links need <AffiliateDisclosure subject="Amazon" wallets /> for the buy-safely note');
  }
  if (data.safetyKitCta === true && tags.length) {
    const cta = body.search(/<SafetyKitCTA\b/);
    if (cta !== -1 && tags.some((match) => Math.abs(match.index - cta) < 400)) {
      errors.push('keep Amazon links away from the Safety Kit callout');
    }
  }
  return errors;
}

function validateArticle(fileName, raw, options = {}) {
  const errors = [];
  let parsed;
  try {
    parsed = matter(raw);
  } catch (error) {
    return [`could not parse frontmatter (${error.message})`];
  }
  const data = parsed.data ?? {};
  const body = parsed.content ?? '';
  const frontmatter = rawFrontmatter(raw);

  for (const key of requiredKeys) {
    if (data[key] === undefined || data[key] === null || data[key] === '') {
      errors.push(`missing ${key}`);
    }
  }

  if (typeof data.title === 'string') scanText('title', data.title, errors);
  if (typeof data.description === 'string') {
    scanText('description', data.description, errors);
    const length = [...data.description].length;
    if (length > 160) errors.push(`description is ${length} characters (max 160)`);
    if (length === 0) errors.push('description is empty');
  } else if (data.description != null) {
    errors.push('description must be a string');
  }

  const slugFromFile = fileName.replace(/\.mdx?$/, '');
  if (typeof data.slug === 'string') {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug)) errors.push(`slug "${data.slug}" is not lowercase kebab-case`);
    if (data.slug !== slugFromFile) errors.push(`slug "${data.slug}" does not match filename "${slugFromFile}"`);
  }

  if (data.pillar != null && !pillars.includes(data.pillar)) {
    errors.push(`pillar "${data.pillar}" is not one of: ${pillars.join(', ')}`);
  }

  if (data.tags != null && (!Array.isArray(data.tags) || data.tags.length === 0 || data.tags.some((tag) => typeof tag !== 'string' || !tag.trim()))) {
    errors.push('tags must be a non-empty list of strings');
  }

  if (!['beginner', 'intermediate'].includes(data.readingLevel)) {
    errors.push('readingLevel must be beginner or intermediate');
  }

  if (data.keyTakeaways != null && (!Array.isArray(data.keyTakeaways) || data.keyTakeaways.length === 0)) {
    errors.push('keyTakeaways must be a non-empty list');
  }

  const publish = rawDate(frontmatter, 'publishDate');
  const updated = rawDate(frontmatter, 'updatedDate');
  if (!publish || !isRealDate(publish)) errors.push('publishDate must be a real YYYY-MM-DD date');
  if (!updated || !isRealDate(updated)) errors.push('updatedDate is missing or invalid');
  if (publish && updated && updated < publish) errors.push('updatedDate is earlier than publishDate');
  if (updated && updated > todayIso()) errors.push('updatedDate is in the future');

  if (!Array.isArray(data.sources)) {
    errors.push('sources must be a list');
  } else {
    if (data.sources.length < 3) errors.push(`only ${data.sources.length} source(s); need at least 3`);
    data.sources.forEach((source, index) => {
      const label = `source ${index + 1}`;
      if (!source || typeof source !== 'object') {
        errors.push(`${label} is not an object`);
        return;
      }
      for (const field of ['title', 'url', 'publisher', 'accessed']) {
        if (typeof source[field] !== 'string' || !source[field].trim()) errors.push(`${label} is missing ${field}`);
      }
      if (typeof source.url === 'string') {
        let parsedUrl;
        try {
          parsedUrl = new URL(source.url);
        } catch {
          errors.push(`${label} URL is invalid`);
        }
        if (parsedUrl && parsedUrl.protocol !== 'https:') errors.push(`${label} URL must be https`);
        if (parsedUrl && ['example.com', 'example.org'].includes(parsedUrl.hostname)) {
          errors.push(`${label} still uses a placeholder host`);
        }
        if (typeof source.url === 'string' && !body.includes(source.url) && !body.includes(source.url.replace(/\/$/, ''))) {
          errors.push(`${label} URL is not linked in the article body`);
        }
      }
      if (typeof source.accessed === 'string' && !isRealDate(source.accessed)) {
        errors.push(`${label} accessed date is invalid`);
      }
    });
  }

  const sourceUrls = new Set(
    (Array.isArray(data.sources) ? data.sources : [])
      .map((source) => (typeof source?.url === 'string' ? normalizeUrl(source.url) : null))
      .filter(Boolean),
  );
  for (const url of extractHttpUrls(body)) {
    if (!sourceUrls.has(normalizeUrl(url))) {
      errors.push(`external link is not in the sources list: ${url}`);
    }
  }

  errors.push(...amazonProblems(data, body, options));

  // Internal links and People Also Ask coverage help search engines and answer engines.
  const selfPath = `/articles/${data.slug}/`;
  const articleLinks = new Set(
    [...body.matchAll(/\]\((\/articles\/[a-z0-9-]+\/)[^)]*\)|href=["'](\/articles\/[a-z0-9-]+\/)/g)]
      .map((match) => match[1] ?? match[2])
      .filter((href) => href !== selfPath),
  );
  if (articleLinks.size < 2) {
    errors.push(`link at least 2 other Satsplain guides in the body (found ${articleLinks.size})`);
  }
  if (!Array.isArray(data.faq) || data.faq.length < 3) {
    errors.push('add at least 3 FAQ entries that match real People Also Ask questions');
  }

  if (!/not financial advice/i.test(body)) {
    errors.push('missing the disclaimer phrase "not financial advice"');
  }

  if (data.safetyKitCta != null && data.safetyKitCta !== true && data.safetyKitCta !== false) {
    errors.push('safetyKitCta must be true or false');
  }
  const ctaTag = body.search(/<SafetyKitCTA\b/);
  const noteHeading = body.search(/^## A note on advice\s*$/m);
  if (data.safetyKitCta === true) {
    if (ctaTag === -1) errors.push('safetyKitCta is true but the article does not include <SafetyKitCTA />');
    else if (noteHeading === -1 || ctaTag > noteHeading) {
      errors.push('SafetyKitCTA must appear before the "A note on advice" section');
    }
    const ctaPath = path.join(root, 'src/components/SafetyKitCTA.astro');
    const ctaSource = fs.existsSync(ctaPath) ? fs.readFileSync(ctaPath, 'utf8') : '';
    if (!ctaSource.includes('safetyKitDisclosure')) {
      errors.push('SafetyKitCTA must render safetyKitDisclosure');
    }
    errors.push(...disclosureProblems());
  } else if (ctaTag !== -1) {
    errors.push('SafetyKitCTA is included but safetyKitCta is not true');
  }

  for (const section of sectionsOf(body)) {
    const meaningful = section.content.replace(/import\s+.+from\s+['"].+['"];?/g, '').trim();
    if (!meaningful && section.heading === '(introduction)') continue;
    if (!meaningful) {
      errors.push(`section "${section.heading}" is empty`);
      continue;
    }
    if (!hasInlineLink(section.content)) {
      errors.push(`section "${section.heading}" has no inline link`);
    }
    const isDisclaimer = /^a note on advice\b/i.test(section.heading);
    if (section.heading !== '(introduction)' && !isDisclaimer) {
      if (!section.heading.trim().endsWith('?')) {
        errors.push(`heading "${section.heading}" must be a question ending in ?`);
      }
      const answer = answerText(section.content);
      if (/^<(Figure|img)\b/i.test(answer)) {
        errors.push(`section "${section.heading}" starts with a diagram; answer the question in a sentence first`);
      } else if ([...answer].length < 40) {
        errors.push(`section "${section.heading}" must answer the question in the opening sentence`);
      }
    }
  }

  const alts = figureAlts(body).filter((alt) => [...alt].length >= 24 && !genericAlt.test(alt.trim()));
  if (alts.length < 2) {
    errors.push(`need at least 2 explanatory diagrams with descriptive alt text (found ${alts.length})`);
  }

  if (typeof data.featuredImage !== 'string' || !/^\/images\/.+\.(svg|webp|avif|png)$/.test(data.featuredImage)) {
    errors.push('featuredImage must be a path like /images/articles/slug.svg');
  } else if (options.checkAssets) {
    const asset = path.join(root, 'public', data.featuredImage.replace(/^\//, ''));
    if (!fs.existsSync(asset)) errors.push(`featured image file is missing: ${data.featuredImage}`);
  }
  if (typeof data.featuredImageAlt !== 'string' || [...data.featuredImageAlt].length < 40 || genericAlt.test(data.featuredImageAlt.trim())) {
    errors.push('featuredImageAlt must be a descriptive sentence of at least 40 characters');
  }
  for (const field of ['featuredImageWidth', 'featuredImageHeight']) {
    if (typeof data[field] !== 'number' || data[field] <= 0) errors.push(`${field} must be a positive number`);
  }

  const prose = [
    body,
    ...(Array.isArray(data.keyTakeaways) ? data.keyTakeaways : []),
    ...(Array.isArray(data.faq) ? data.faq.flatMap((item) => [item?.question, item?.answer]) : []),
    ...(Array.isArray(data.tags) ? data.tags : []),
  ].join('\n');
  scanText('article text', prose, errors);

  if (Array.isArray(data.faq)) {
    data.faq.forEach((item, index) => {
      if (!item?.question || !item?.answer) errors.push(`FAQ ${index + 1} needs a question and answer`);
    });
  }

  return errors;
}

function selfTest() {
  const failures = [];
  const base = `---
title: "A fine title"
description: "Short description."
slug: fine-title
pillar: crypto-basics
tags:
  - bitcoin
publishDate: 2026-11-01
updatedDate: 2026-11-19
readingLevel: beginner
featuredImage: "/images/articles/what-is-bitcoin.svg"
featuredImageAlt: "A descriptive featured image alt text that explains the picture for someone who cannot see it."
featuredImageWidth: 800
featuredImageHeight: 450
keyTakeaways:
  - "One idea."
faq:
  - question: "One?"
    answer: "Yes."
  - question: "Two?"
    answer: "Yes."
  - question: "Three?"
    answer: "Yes."
sources:
  - title: "Bitcoin FAQ"
    url: "https://bitcoin.org/en/faq"
    publisher: "Bitcoin.org"
    accessed: "2026-11-19"
  - title: "How it works"
    url: "https://bitcoin.org/en/how-it-works"
    publisher: "Bitcoin.org"
    accessed: "2026-11-19"
  - title: "Investor.gov"
    url: "https://www.investor.gov/additional-resources/spotlight/crypto-assets"
    publisher: "SEC"
    accessed: "2026-11-19"
---

See the [FAQ](https://bitcoin.org/en/faq). Also read [What is Bitcoin?](/articles/what-is-bitcoin/) and [What is a seed phrase?](/articles/what-is-a-seed-phrase/).

## What does this section explain?

The [how it works page](https://bitcoin.org/en/how-it-works) explains the ledger. [Investor.gov](https://www.investor.gov/additional-resources/spotlight/crypto-assets) names the category.

<img alt="A ledger diagram showing one block pointing at the block before it so the chain can be checked." src="/diagrams/blockchain-links.svg" width="440" height="640" />
<img alt="A second diagram showing a private key beside the public record it can spend." src="/diagrams/transaction-flow.svg" width="440" height="760" />

## A note on advice

This page is general education, not financial advice. Read the [disclaimer](/disclaimer/).
`;
  const ok = validateArticle('fine-title.md', base);
  if (ok.length) failures.push(`valid fixture failed: ${ok.join('; ')}`);

  const tooLong = base.replace('Short description.', 'x'.repeat(161));
  if (!validateArticle('fine-title.md', tooLong).some((error) => error.includes('160'))) {
    failures.push('did not catch a long description');
  }
  const hype = base.replace('See the', 'See the guaranteed');
  if (!validateArticle('fine-title.md', hype).some((error) => error.includes('guaranteed'))) {
    failures.push('did not catch hype language');
  }
  const noLink = base.replace('## What does this section explain?\n\nThe [how it works page](https://bitcoin.org/en/how-it-works) explains the ledger. [Investor.gov](https://www.investor.gov/additional-resources/spotlight/crypto-assets) names the category.', '## What does this section explain?\n\nNo source in this section at all, just a long enough claim without any link here.');
  if (!validateArticle('fine-title.md', noLink).some((error) => error.includes('no inline link'))) {
    failures.push('did not catch a section without a link');
  }
  const optedIn = base.replace('readingLevel: beginner', 'readingLevel: beginner\nsafetyKitCta: true');
  if (!validateArticle('fine-title.md', optedIn).some((error) => error.includes('<SafetyKitCTA />'))) {
    failures.push('did not catch safetyKitCta without the component');
  }
  const optedInWithCta = optedIn.replace('## A note on advice', '<SafetyKitCTA />\n\n## A note on advice');
  const ctaErrors = validateArticle('fine-title.md', optedInWithCta);
  if (ctaErrors.some((error) => /SafetyKitCTA|safetyKitDisclosure|financial interest/.test(error))) {
    failures.push(`valid safety kit fixture failed: ${ctaErrors.join('; ')}`);
  }
  const lateCta = optedIn.replace(
    '## A note on advice\n\nThis page is general education, not financial advice. Read the [disclaimer](/disclaimer/).',
    '## A note on advice\n\nThis page is general education, not financial advice. Read the [disclaimer](/disclaimer/).\n\n<SafetyKitCTA />',
  );
  if (!validateArticle('fine-title.md', lateCta).some((error) => error.includes('before the "A note on advice"'))) {
    failures.push('did not catch a Safety Kit callout after the advice note');
  }
  const strayCta = base.replace('## A note on advice', '<SafetyKitCTA />\n\n## A note on advice');
  if (!validateArticle('fine-title.md', strayCta).some((error) => error.includes('safetyKitCta is not true'))) {
    failures.push('did not catch a Safety Kit callout without opt-in');
  }
  const amazonBody = base.replace(
    '## A note on advice',
    '<AffiliateDisclosure subject="Amazon" />\n\nA book helps: <AmazonLink asin="0123456789" title="A Plain Book" kind="book" />.\n\n## A note on advice',
  );
  if (validateArticle('fine-title.md', amazonBody, { amazonTag: 'satsplain-20' }).length) {
    failures.push(`valid Amazon fixture failed: ${validateArticle('fine-title.md', amazonBody, { amazonTag: 'satsplain-20' }).join('; ')}`);
  }
  if (!validateArticle('fine-title.md', amazonBody, { amazonTag: '' }).some((error) => error.includes('amazonAssociateTag'))) {
    failures.push('did not catch an Amazon link without a tag');
  }
  const plateLink = amazonBody.replace('A Plain Book', 'Steel Seed Plate');
  if (!validateArticle('fine-title.md', plateLink, { amazonTag: 'satsplain-20' }).some((error) => error.includes('never get Amazon links'))) {
    failures.push('did not catch an Amazon link to a seed backup product');
  }
  const walletOk = amazonBody
    .replace('<AffiliateDisclosure subject="Amazon" />', '<AffiliateDisclosure subject="Amazon" wallets />')
    .replace('pillar: crypto-basics', 'pillar: wallets-and-security')
    .replace('asin="0123456789" title="A Plain Book" kind="book"', 'asin="B07M6R4NK3" title="Ledger Nano" kind="hardware-wallet"');
  const walletErrors = validateArticle('fine-title.md', walletOk, { amazonTag: 'satsplain-20' });
  if (walletErrors.length) failures.push(`valid wallet fixture failed: ${walletErrors.join('; ')}`);
  const walletWrongPillar = walletOk.replace('pillar: wallets-and-security', 'pillar: taxes-and-rules');
  if (!validateArticle('fine-title.md', walletWrongPillar, { amazonTag: 'satsplain-20' }).some((error) => error.includes('not allowed in this pillar'))) {
    failures.push('did not catch a wallet link in the taxes pillar');
  }
  const picksNoCite = base.replace('## A note on advice', '<WalletPicks />\n\n## A note on advice');
  if (!validateArticle('fine-title.md', picksNoCite, { amazonTag: 'satsplain-20' }).some((error) => error.includes("maker's own buying guidance"))) {
    failures.push('did not catch WalletPicks without a cited buying guide');
  }
  const walletUnlisted = walletOk.replace('B07M6R4NK3', 'B000000000');
  if (!validateArticle('fine-title.md', walletUnlisted, { amazonTag: 'satsplain-20' }).some((error) => error.includes('approvedProducts'))) {
    failures.push('did not catch an unapproved wallet ASIN');
  }
  const noDisclosure = amazonBody.replace('<AffiliateDisclosure subject="Amazon" />', '');
  if (!validateArticle('fine-title.md', noDisclosure, { amazonTag: 'satsplain-20' }).some((error) => error.includes('AffiliateDisclosure'))) {
    failures.push('did not catch an Amazon link without a disclosure');
  }
  const rawLink = base.replace('See the [FAQ]', 'See [a book](https://www.amazon.com/dp/0123456789) and the [FAQ]');
  if (!validateArticle('fine-title.md', rawLink).some((error) => error.includes('raw Amazon URL'))) {
    failures.push('did not catch a raw Amazon URL');
  }
  if (failures.length) {
    console.error('Self-test failed:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log('Self-test passed.');
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

function pageRoute(file) {
  let rel = path.relative(pagesDir, file).split(path.sep).join('/');
  if (rel === 'rss.xml.ts') return '/rss.xml';
  if (!rel.endsWith('.astro')) return null;
  rel = rel.slice(0, -'.astro'.length);
  if (rel === '404') return null;
  if (rel.includes('[')) return null;
  if (rel.endsWith('/index')) rel = rel.slice(0, -'/index'.length);
  if (rel === 'index') rel = '';
  if (!rel) return '/';
  return `/${rel}/`;
}

function normalizeRoute(pathname) {
  if (!pathname.startsWith('/')) return null;
  if (pathname === '/') return '/';
  const hasExtension = /\.[a-z0-9]+$/i.test(pathname);
  if (hasExtension) return pathname;
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

function idsInFile(file, seen = new Set()) {
  if (!file || seen.has(file) || !fs.existsSync(file)) return [];
  seen.add(file);
  const text = fs.readFileSync(file, 'utf8');
  const ids = [...text.matchAll(/\sid=["']([^"']+)["']/g)].map((match) => match[1]);
  for (const match of text.matchAll(/from\s+['"](\.[^'"]+\.astro)['"]/g)) {
    ids.push(...idsInFile(path.resolve(path.dirname(file), match[1]), seen));
  }
  return ids;
}

function headingIds(body) {
  const slugger = new GithubSlugger();
  const ids = [];
  for (const match of body.matchAll(/^(#{1,6})\s+(.+)$/gm)) {
    ids.push(slugger.slug(match[2].trim()));
  }
  return ids;
}

function collectSite() {
  const routes = new Set(['/']);
  const anchors = new Map();
  const add = (route, ids) => {
    routes.add(route);
    const set = anchors.get(route) ?? new Set(['main']);
    for (const id of ids) set.add(id);
    anchors.set(route, set);
  };

  for (const file of walk(path.join(root, 'public'))) {
    const rel = path.relative(path.join(root, 'public'), file).split(path.sep).join('/');
    routes.add(`/${rel}`);
  }

  for (const file of walk(pagesDir)) {
    const route = pageRoute(file);
    if (route) add(route, idsInFile(file));
  }

  const articleLayout = path.join(root, 'src/layouts/Article.astro');
  const articleIds = idsInFile(articleLayout);
  for (const file of fs.readdirSync(articlesDir).filter((name) => /\.mdx?$/.test(name))) {
    const raw = fs.readFileSync(path.join(articlesDir, file), 'utf8');
    const parsed = matter(raw);
    if (parsed.data.draft) continue;
    const slug = parsed.data.slug;
    add(`/articles/${slug}/`, [...articleIds, ...headingIds(parsed.content)]);
  }

  const glossaryRoute = '/glossary/';
  const glossaryAnchors = anchors.get(glossaryRoute) ?? new Set(['main']);
  for (const id of glossaryIds) glossaryAnchors.add(id);
  for (const id of glossaryIds) {
    const letter = id[0]?.toLowerCase();
    if (letter) glossaryAnchors.add(`letter-${letter}`);
  }
  'abcdefghijklmnopqrstuvwxyz'.split('').forEach((letter) => glossaryAnchors.add(`letter-${letter}`));
  anchors.set(glossaryRoute, glossaryAnchors);
  routes.add(glossaryRoute);

  return { routes, anchors };
}

function checkInternalLinks(articleBodies) {
  const { routes, anchors } = collectSite();
  const errors = [];
  const files = [
    ...walk(path.join(root, 'src')).filter((file) => /\.(astro|md|mdx)$/.test(file)),
  ];

  const consider = (from, raw) => {
    if (!raw || raw.startsWith('http') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('#')) return;
    const hashIndex = raw.indexOf('#');
    const pathPart = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
    const hash = hashIndex === -1 ? '' : decodeURIComponent(raw.slice(hashIndex + 1));
    const route = normalizeRoute(pathPart.split('?')[0]);
    if (!route) return;
    if (!routes.has(route)) {
      errors.push(`${from} links to missing route ${raw}`);
      return;
    }
    if (hash) {
      const known = anchors.get(route);
      if (known && !known.has(hash)) errors.push(`${from} links to missing anchor ${raw}`);
    }
  };

  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    for (const raw of extractInternal(text)) consider(rel, raw);
  }
  return errors;
}

function checkBuiltHtml() {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) {
    console.error('dist/ is missing. Run npm run build before --dist.');
    process.exit(1);
  }
  const htmlFiles = walk(dist).filter((file) => file.endsWith('.html') || file.endsWith('.svg'));
  const routes = new Map();
  for (const file of htmlFiles) {
    if (!file.endsWith('.html')) continue;
    let rel = path.relative(dist, file).split(path.sep).join('/');
    if (rel === '404.html') continue;
    let route;
    if (rel === 'index.html') route = '/';
    else if (rel.endsWith('/index.html')) route = `/${rel.slice(0, -'index.html'.length)}`;
    else route = `/${rel}`;
    routes.set(route, file);
  }
  for (const file of walk(dist)) {
    if (file.endsWith('.html')) continue;
    const rel = `/${path.relative(dist, file).split(path.sep).join('/')}`;
    routes.set(rel, file);
  }

  const errors = [];
  for (const [route, file] of routes) {
    if (!file.endsWith('.html')) continue;
    const html = fs.readFileSync(file, 'utf8');
    const ids = new Set([...html.matchAll(/\sid=["']([^"']+)["']/g)].map((match) => match[1]));
    const refs = [
      ...html.matchAll(/(?:href|src)=["']([^"']+)["']/g),
    ].map((match) => match[1]);
    for (const ref of refs) {
      if (!ref || ref.startsWith('http') || ref.startsWith('mailto:') || ref.startsWith('tel:') || ref.startsWith('data:')) continue;
      const base = route.endsWith('/') ? `https://satsplain.com${route}` : `https://satsplain.com${route}/`;
      const url = new URL(ref, base);
      if (url.origin !== 'https://satsplain.com') continue;
      const target = normalizeRoute(url.pathname) ?? url.pathname;
      const targetFile = routes.get(target) || routes.get(url.pathname);
      if (!targetFile) {
        errors.push(`${route} -> missing ${ref}`);
        continue;
      }
      if (url.hash && targetFile.endsWith('.html')) {
        const targetHtml = fs.readFileSync(targetFile, 'utf8');
        const targetIds = new Set([...targetHtml.matchAll(/\sid=["']([^"']+)["']/g)].map((match) => match[1]));
        const id = decodeURIComponent(url.hash.slice(1));
        if (id && !targetIds.has(id)) errors.push(`${route} -> missing anchor ${ref}`);
      }
    }
    void ids;
  }
  return errors;
}

function checkSafetyKitPage() {
  const errors = [];
  const pagePath = path.join(root, 'src/pages/safety-kit.astro');
  if (!fs.existsSync(pagePath)) {
    errors.push('src/pages/safety-kit.astro is missing');
    return errors;
  }
  const page = fs.readFileSync(pagePath, 'utf8');
  if (!page.includes('safetyKitDisclosure')) errors.push('safety-kit page must show safetyKitDisclosure');
  if (/aggregateRating|reviewCount|ratingValue/i.test(page)) {
    errors.push('safety-kit page must not include ratings or reviews');
  }
  const preorderUrl = safetyKitPreorderUrl();
  const price = safetyKitPrice();
  const amazonUrl = safetyKitAmazonUrl();
  const listed = amazonUrl.startsWith('https://');
  const preordering = !listed && preorderUrl.startsWith('https://');
  if (preordering) {
    if (!page.includes('Pre-order now:')) errors.push('safety-kit page must include the pre-order button');
    if (!page.includes('preorderUrl')) errors.push('safety-kit page must use safetyKit.preorderUrl');
    if (!page.includes('href="/refunds/"')) errors.push('safety-kit page must link to /refunds/');
    if (!page.includes('safetyKitProduct')) errors.push('safety-kit page must include the product schema while pre-orders are open');
    if (price !== '39.99') errors.push('safetyKit price must be 39.99 USD while the pre-order link is set');
  } else if (!listed) {
    if (!/not yet for sale/i.test(page)) errors.push('safety-kit page must include a not-yet-for-sale note');
    if (!/coming soon/i.test(page)) errors.push('safety-kit page must include a coming-soon note');
  }
  errors.push(...disclosureProblems());

  const formPath = path.join(root, 'src/components/WaitlistForm.astro');
  const form = fs.existsSync(formPath) ? fs.readFileSync(formPath, 'utf8') : '';
  if (!form.includes('The waitlist opens soon')) {
    errors.push('WaitlistForm must show "The waitlist opens soon" when no endpoint is set');
  }
  if (!form.includes('formAction')) errors.push('WaitlistForm must use waitlist.formAction');
  if (!form.includes('emailField')) errors.push('WaitlistForm must use waitlist.emailField');
  if (!form.includes('honeypotField')) errors.push('WaitlistForm must include a honeypot field');

  const ctaPath = path.join(root, 'src/components/SafetyKitCTA.astro');
  const cta = fs.existsSync(ctaPath) ? fs.readFileSync(ctaPath, 'utf8') : '';
  if (!cta.includes('/safety-kit/')) errors.push('SafetyKitCTA must link to /safety-kit/');
  if (!cta.includes('View on Amazon')) errors.push('SafetyKitCTA must be able to show "View on Amazon"');
  if (!cta.includes('sponsored') || !cta.includes('nofollow')) {
    errors.push('the Amazon link must use rel="sponsored nofollow"');
  }
  if (!cta.includes('safetyKitDisclosure')) errors.push('SafetyKitCTA must render safetyKitDisclosure');
  if (cta.includes('buy.stripe.com')) errors.push('SafetyKitCTA must link to /safety-kit/, not the Stripe checkout');
  if (preordering && !/pre-order/i.test(cta)) errors.push('SafetyKitCTA must use pre-order wording while pre-orders are open');

  const footer = fs.readFileSync(path.join(root, 'src/components/Footer.astro'), 'utf8');
  const header = fs.readFileSync(path.join(root, 'src/components/Header.astro'), 'utf8');
  if (!footer.includes('/safety-kit/') && !header.includes('/safety-kit/')) {
    errors.push('Safety Kit must be linked from the site nav or the footer');
  }
  if (!footer.includes('/refunds/')) errors.push('footer must link to /refunds/');
  if (!fs.existsSync(path.join(root, 'src/pages/refunds.astro'))) errors.push('src/pages/refunds.astro is missing');

  const privacy = fs.readFileSync(path.join(root, 'src/pages/privacy.astro'), 'utf8');
  if (preordering) {
    if (!/stripe/i.test(privacy)) errors.push('privacy page must say payments are processed by Stripe');
    if (!/shipping address/i.test(privacy)) errors.push('privacy page must say Satsplain receives the shipping address');
    if (!/name, email/i.test(privacy)) errors.push('privacy page must say Satsplain receives the name and email');
  } else if (!/waitlist/i.test(privacy)) {
    errors.push('privacy page must describe the Safety Kit waitlist while pre-orders are closed');
  }
  // The guide email provider configured in site.ts must be named in the privacy policy.
  // Any other email or form provider must not be, so the policy never names a service the site does not use.
  const newsletterProvider = newsletterProviderName();
  if (newsletterProvider && !privacy.toLowerCase().includes(newsletterProvider.toLowerCase())) {
    errors.push(`privacy page must name the guide email provider (${newsletterProvider})`);
  }
  const otherProviders = ['mailchimp', 'buttondown', 'convertkit', 'formspree', 'beehiiv', 'kit\\.com']
    .filter((name) => name !== (newsletterProvider || '').toLowerCase());
  if (new RegExp(otherProviders.join('|'), 'i').test(privacy)) {
    errors.push('privacy page must not name an email or form provider the site does not use');
  }

  for (const rel of ['src/pages/about.astro', 'src/pages/affiliate-disclosure.astro', 'src/pages/editorial-policy.astro']) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    if (!text.includes('Safety Kit')) errors.push(`${rel} must disclose the Safety Kit`);
  }

  const siteSource = readSiteSource();
  if (!siteSource.includes('PUBLIC_WAITLIST_FORM_ACTION')) {
    errors.push('waitlist.formAction must read PUBLIC_WAITLIST_FORM_ACTION');
  }
  if (!siteSource.includes("emailField: 'email'")) errors.push("waitlist.emailField must be 'email'");
  if (!/amazonUrl:/.test(siteSource) || !/status:/.test(siteSource)) {
    errors.push('safetyKit must include amazonUrl and status');
  }
  return errors;
}

function checkSafetyKitDist() {
  const errors = [];
  const disclosure = safetyKitDisclosureText();
  const amazonUrl = safetyKitAmazonUrl();
  const preorderUrl = safetyKitPreorderUrl();
  const listed = amazonUrl.startsWith('https://');
  const preordering = !listed && preorderUrl.startsWith('https://');
  const dist = path.join(root, 'dist');
  const kitFile = path.join(dist, 'safety-kit/index.html');
  if (!fs.existsSync(kitFile)) {
    errors.push('dist/safety-kit/index.html is missing');
  } else {
    const html = fs.readFileSync(kitFile, 'utf8');
    if (disclosure && !html.includes(disclosure)) errors.push('built safety-kit page is missing the product disclosure');
    if (/aggregateRating|reviewCount|ratingValue/i.test(html)) {
      errors.push('built safety-kit page includes a rating or review');
    }
    if (listed) {
      if (!html.includes('View on Amazon')) errors.push('built safety-kit page is missing the Amazon link');
      if (!/rel="[^"]*sponsored[^"]*"/.test(html) || !/rel="[^"]*nofollow[^"]*"/.test(html)) {
        errors.push('built Amazon link is missing rel="sponsored nofollow"');
      }
    } else if (preordering) {
      const button = `Pre-order now: $39.99, free US shipping`;
      if (!html.includes(button)) errors.push(`built safety-kit page is missing the button "${button}"`);
      if (!html.includes(`href="${preorderUrl}"`)) errors.push('built pre-order button does not use the Stripe URL');
      if (!html.includes('ships within 4-6 weeks')) errors.push('built safety-kit page is missing the ship window');
      if (!html.includes('Full refund anytime before it ships')) errors.push('built safety-kit page is missing the refund sentence');
      if (!html.includes('href="/contact/"')) errors.push('built safety-kit page must link the contact URL');
      if (!html.includes('Charges appear as 9NTH DIMENSION')) errors.push('built safety-kit page is missing the card-statement line');
      if (!html.includes('applicable sales tax') || !html.includes('US shipping addresses only') || !html.includes('Up to 5 per order')) {
        errors.push('built safety-kit page is missing tax, US-only, or quantity details');
      }
      if (html.includes('The waitlist opens soon') || html.includes('<form')) {
        errors.push('built safety-kit page still shows the waitlist while pre-orders are open');
      }
      if (/not yet for sale/i.test(html)) errors.push('built safety-kit page still says the kit is not yet for sale');
      const ldMatch = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/);
      if (!ldMatch) errors.push('built safety-kit page is missing JSON-LD');
      else {
        const graph = JSON.parse(ldMatch[1])['@graph'] ?? [];
        const product = graph.find((node) => node['@type'] === 'Product');
        const offer = product?.offers;
        if (!product) errors.push('built safety-kit page is missing Product schema');
        if (offer?.['@type'] !== 'Offer') errors.push('built safety-kit page is missing an Offer');
        if (offer?.price !== '39.99' || offer?.priceCurrency !== 'USD') {
          errors.push('built Offer must be price 39.99 USD');
        }
        if (offer?.availability !== 'https://schema.org/PreOrder') {
          errors.push('built Offer availability must be https://schema.org/PreOrder');
        }
        if (offer?.url !== preorderUrl) errors.push('built Offer url must be the Stripe link');
        const rate = offer?.shippingDetails?.shippingRate;
        const country = offer?.shippingDetails?.shippingDestination?.addressCountry;
        if (rate?.value !== '0' || rate?.currency !== 'USD' || country !== 'US') {
          errors.push('built Offer must include free shipping to the US');
        }
        if (product?.brand?.name !== 'Satsplain') errors.push('built Product brand must be Satsplain');
      }
    } else {
      if (/"@type"\s*:\s*"Product"/.test(html) || /"@type"\s*:\s*"Offer"/.test(html)) {
        errors.push('built safety-kit page uses Product or Offer schema before a pre-order or Amazon link is set');
      }
      if (!/not yet for sale/i.test(html)) errors.push('built safety-kit page is missing the not-yet-for-sale note');
      if (!/coming soon/i.test(html)) errors.push('built safety-kit page is missing the coming-soon note');
      if (!html.includes('The waitlist opens soon')) {
        errors.push('built safety-kit page should show the waitlist message');
      }
      if (html.includes('View on Amazon')) errors.push('built safety-kit page shows an Amazon link before amazonUrl is set');
    }
  }
  if (preordering) {
    const refunds = path.join(dist, 'refunds/index.html');
    if (!fs.existsSync(refunds)) errors.push('dist/refunds/index.html is missing');
  }

  const sitemap = walk(dist)
    .filter((file) => file.endsWith('.xml') && path.basename(file).includes('sitemap'))
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
  if (!sitemap.includes('https://satsplain.com/safety-kit/')) errors.push('sitemap is missing /safety-kit/');
  if (preordering && !sitemap.includes('https://satsplain.com/refunds/')) errors.push('sitemap is missing /refunds/');

  const llmsPath = path.join(dist, 'llms.txt');
  if (!fs.existsSync(llmsPath) || !fs.readFileSync(llmsPath, 'utf8').includes('https://satsplain.com/safety-kit/')) {
    errors.push('llms.txt is missing the Safety Kit page');
  }

  for (const file of fs.readdirSync(articlesDir).filter((name) => /\.mdx?$/.test(name))) {
    const parsed = matter(fs.readFileSync(path.join(articlesDir, file), 'utf8'));
    if (parsed.data.safetyKitCta !== true || parsed.data.draft) continue;
    const htmlPath = path.join(dist, 'articles', parsed.data.slug, 'index.html');
    if (!fs.existsSync(htmlPath)) {
      errors.push(`${file} safetyKitCta page was not built`);
      continue;
    }
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes('safety-kit-cta')) errors.push(`${file} built page is missing the Safety Kit callout`);
    if (disclosure && !html.includes(disclosure)) errors.push(`${file} built page is missing the Safety Kit disclosure`);
    const ctaAt = html.indexOf('class="safety-kit-cta"');
    const noteAt = html.indexOf('id="a-note-on-advice"');
    if (noteAt === -1) errors.push(`${file} built page is missing the advice-note heading`);
    else if (ctaAt === -1 || ctaAt > noteAt) errors.push(`${file} Safety Kit callout renders after the advice note`);
    if (!listed && !html.includes('href="/safety-kit/"')) {
      errors.push(`${file} Safety Kit callout should link to /safety-kit/ while amazonUrl is empty`);
    }
    if (preordering && !/pre-order/i.test(html)) {
      errors.push(`${file} Safety Kit callout should use pre-order wording`);
    }
    if (preordering && html.includes('buy.stripe.com')) {
      errors.push(`${file} Safety Kit callout must not link straight to Stripe`);
    }
    if (listed && !html.includes('View on Amazon')) {
      errors.push(`${file} Safety Kit callout should show View on Amazon once amazonUrl is set`);
    }
  }
  return errors;
}

function main() {
  selfTest();
  const files = fs.readdirSync(articlesDir).filter((name) => /\.mdx?$/.test(name));
  const seenTitles = new Map();
  const seenSlugs = new Map();
  const problems = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(articlesDir, file), 'utf8');
    const errors = validateArticle(file, raw, { checkAssets: true });
    const data = matter(raw).data;
    if (typeof data.title === 'string') {
      const key = data.title.trim().toLowerCase();
      if (seenTitles.has(key)) errors.push(`duplicate title also used by ${seenTitles.get(key)}`);
      else seenTitles.set(key, file);
    }
    if (typeof data.slug === 'string') {
      if (seenSlugs.has(data.slug)) errors.push(`duplicate slug also used by ${seenSlugs.get(data.slug)}`);
      else seenSlugs.set(data.slug, file);
    }
    if (errors.length) problems.push({ file, errors });
  }

  const linkErrors = checkInternalLinks();
  if (linkErrors.length) problems.push({ file: 'internal links', errors: linkErrors });

  const kitErrors = checkSafetyKitPage();
  if (kitErrors.length) problems.push({ file: 'safety kit', errors: kitErrors });

  if (checkDist) {
    const built = checkBuiltHtml();
    if (built.length) problems.push({ file: 'built HTML', errors: built });
    const kitBuilt = checkSafetyKitDist();
    if (kitBuilt.length) problems.push({ file: 'safety kit build', errors: kitBuilt });
  }

  if (problems.length) {
    console.error(`Article quality gate failed (${problems.reduce((sum, item) => sum + item.errors.length, 0)} problems):`);
    for (const problem of problems) {
      console.error(`\n${problem.file}`);
      for (const error of problem.errors) console.error(`  - ${error}`);
    }
    process.exit(1);
  }

  console.log(`Article quality gate passed (${files.length} articles, internal links ok${checkDist ? ', built HTML ok' : ''}).`);
}

main();
