# Search and AI answers

How Satsplain pages are built to rank in Google and to be quoted by answer engines (Google AI Overviews and AI Mode, ChatGPT search, Perplexity, Claude, Copilot). Copy rules are in [copy-style.md](copy-style.md).

## What Google says

Google's guide to [generative AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) says there is no special schema, file, or chunking needed to appear in AI features. A page must be indexed and eligible for a snippet, and content that is unique, useful, and first-hand does best. So the work is ordinary SEO done well, plus writing that is easy to quote.

## What every article already does (enforced by the gate)

- An answer box (key takeaways) at the top. The first takeaway answers the headline in one sentence.
- Every `##` is a real question, and its first sentence is the answer.
- A primary source linked in every section, and a sources list with access dates. Answer engines prefer pages they can verify.
- `BlogPosting` schema with `citation`, `articleSection`, `wordCount`, `dateModified`, and an author that links to `/research-desk/`.
- `FAQPage` schema when the article has an `faq` list. Answers only restate facts cited in the body.
- `HowTo` schema when the article is a procedure and sets `howTo`.
- `BreadcrumbList`, `Organization` (with `sameAs` social profiles and `knowsAbout`), and `WebSite` on every page.
- `about` on each article lists the glossary terms its title and tags name, as `DefinedTerm` links into `/glossary/`.
- At least two links to other Satsplain guides in the body, and at least three FAQ entries that match real People Also Ask questions. The gate checks both.

## What the site does

- `/sitemap.xml` and `/sitemap-index.xml` both serve the sitemap. `robots.txt` lists both.
- `robots.txt` allows the search and answer-engine crawlers by name. The robots meta tag allows large image previews and full snippets.
- Topic hubs carry `CollectionPage` and `ItemList` schema listing their guides.
- `llms.txt` and `llms-full.txt` (with each guide's FAQ) are rebuilt from the articles on every build. Google ignores them; some other answer engines read them, and they cost nothing.
- `twitter:site` is `@satsplain`. Social profiles live in `social` in `src/data/site.ts`. Add one only after the account exists.
- `/research-desk/` is the author page: who writes, how guides are checked, and every published guide.

## Picking the query

1. Start from what beginners type: Google autocomplete, People Also Ask, Reddit titles, and the Content Plans folder.
2. Pick one primary query and two or three close variants. Put them in the PR body.
3. The headline uses the primary query's words. The slug is the primary query, shortened.
4. Use variants as `##` questions or FAQ entries only when the article truly answers them.
5. Link to at least two other Satsplain guides where they help, and add a link back to the new guide from the most related older guide when it fits naturally.

## Still open (needs Goddess Rogenie)

- Search Console verification: set `PUBLIC_GOOGLE_SITE_VERIFICATION` once she sends the code.
- GitHub Pages "Enforce HTTPS", the apex AAAA records, and protecting `main` are repository settings, not code.
- A named human reviewer (`reviewedBy`) would strengthen trust signals for money topics. Only a real person who actually reviews the page may be named.
