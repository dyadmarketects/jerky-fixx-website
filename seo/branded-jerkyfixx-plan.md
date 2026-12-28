# Plan: win the one word branded search "jerkyfixx"

Version 2, 2026-12-28, revised after three independent audits (correctness, completeness, effectiveness). Owner: Vince King (DYAD Marketects). The weekly SEO audit reads this file every run.

This file lives on the `seo-notes` branch on purpose. GitHub Pages serves `main` as jerkyfixx.com, so SEO notes on `main` would be published on the brand's own domain. Don't write the term Google substitutes in any file; call it "the substituted term".

## The problem

Searching `jerkyfixx` on Google shows "These are results for [the substituted term] / Search instead for jerkyfixx". The substituted term is an adult streaming app, so the top result and the AI Overview are 18+ content, even with SafeSearch on Blur. Seen 2026-12-28.

This is Google's automatic spelling replacement, not a ranking drop. Google replaces a query when it's "very confident" the person meant something else, and it keeps learning from whether people accept the replacement or click "Search instead" ([Google](https://blog.google/products/search/abcs-spelling-google-search/)). For brand names, John Mueller says the fix comes from how the site and other sites write the name, and that it "will take time" ([SER](https://seroundtable.com/company-name-incorrect-space-in-google-24761.html), [SER](https://www.seroundtable.com/one-letter-domain-difference-google-41182.html)). No form turns a correction off.

What's already in place: the WebSite and LocalBusiness schema list "JerkyFixx" and "jerkyfixx.com" as alternate names, `llms.txt` notes the spelling, and every footer shows jerkyfixx@gmail.com. The site isn't the gap. Outside signals and real searches are.

## Guardrails (current strategy stays intact)

- No title, H1, meta description, schema name or page ownership changes for this plan.
- No new pages, doorway pages, keyword lists, hidden text, misspelling stuffing or FAQ schema.
- The weekly audit's CTR rewrite trigger never fires on branded queries. Their CTR means nothing while the correction is active.
- Never organize, pay for or automate searches or "Search instead" clicks. Only natural customer behavior counts.
- Never invent facts, reviews, press or awards. The weekly audit only proposes; Vince merges.

## Actions, in order of expected impact

1. **Google Business Profile reinstatement** (outside our control; keep pushing the appeal). Once it's live, name "Jerky Fixx", website https://jerkyfixx.com, and a category that matches the site. A verified entity is the strongest "this is a real name" signal.
2. **5 to 10 real outside pages that pair "Jerky Fixx" with jerkyfixx.com:** NM Jerky Fest vendor or winners page, local press (ABQ Journal, Alibi, OnlyInYourState), Yelp, Bing Places, Apple Business Connect, and jerkyup.com and newmexico.org if they accept the business. Add each profile to `sameAs` once it exists.
3. **Print "jerkyfixx.com · @jerky_fixx" on bags, stickers and booth signs.** Real customers then look the brand up and click through. Don't print "search jerkyfixx" until the correction clears; until then a direct URL or QR code keeps customers away from the adult result. Tell a confused customer one to one to search "Jerky Fixx" or type the domain, but never put that on print or the site.
4. **On-site consistency PR (#12):** the footer now reads "Jerky Fixx (jerkyfixx.com), with two X's (not Jerky Fix)." and /our-story/ starts its social line with "Find us at jerkyfixx.com". Small, low risk, honest sitemap dates. No lowercase alternateName (matching isn't case sensitive) and no lastmod bump for footer-only pages.
5. **Matching handles only where the family will post** (likely TikTok or YouTube). Use `jerky_fixx` to match Instagram and Threads, or `jerkyfixx` if that's taken; check availability first. Empty profiles add nothing.
6. **GitHub repo:** set its website field to https://jerkyfixx.com (it's empty and the repo ranks for the brand), or make the repo private.
7. **Google feedback, monthly:** on the `jerkyfixx` results page, send feedback on the AI Overview (thumbs down) and on the adult result (three dot menu). Low impact, but free. Also check whether typing "jerky" in Google suggests the substituted term; if it does, report it under Google's autocomplete policy ([Google](https://support.google.com/websearch/answer/7368877)).
8. **Not now:** Wikidata. It needs serious public references ([Wikidata](https://www.wikidata.org/wiki/Wikidata:Items)). Revisit after real press or award coverage.

## Measurement (cloud only, no PC)

Data source: Windsor.ai `searchconsole` connector with sc-domain:jerkyfixx.com. The property needs a one-time sign-in with the Google account that owns it. Optional: Windsor `bing_webmaster` for Bing, which also feeds DuckDuckGo and Yahoo.

Search Console hides rare queries for privacy and doesn't say whether it logs the typed or the corrected query ([Google](https://developers.google.com/search/blog/2022/10/performance-data-deep-dive)), so "zero impressions" is ambiguous. The only true test is a person looking at Google.

Every weekly run appends one row to `seo/branded-log.csv` on this branch:
`date, gsc_connected, jerkyfixx_impr, jerkyfixx_clicks, jerkyfixx_pos, jerky_fixx_impr, jerky_fixx_clicks, jerky_fixx_pos, jerky_fix_impr, branded_clicks_total, nonbranded_clicks_total, home_clicks, manual_check_date, manual_check_result`
Exact-query values are 28-day Search Console numbers. `branded_clicks_total` covers every query containing "fixx", "fix" or "jerkyfixx".

Status rules the weekly run applies (28 day windows):

| Condition | Status | Action |
|---|---|---|
| jerkyfixx 0 to 4 impressions | Correction likely active | No on-site action; list the open off-site items |
| jerkyfixx 5+ impressions at position 3 or better | Partly recognized | Keep going |
| jerkyfixx 20+ impressions at position 1.5 or better, 2 runs in a row | Likely cleared | Ask Vince for the manual check |
| Branded clicks up 25%+ over the first 8 logged weeks | Signals working | None |
| Branded clicks flat 8 weeks with GBP live | Stalled | Escalate the press and citation push |
| Branded clicks down 20%+ vs the prior run | Warning | Flag at the top of the report |
| A non-branded tracked query (30+ impressions) drops 3+ positions within 3 weeks of PR #12 merging | Guardrail | Propose reverting the footer line |

**Manual check, first week of each month, on any phone:** private tab, search `jerkyfixx`, note whether Google still replaces it. Record the date and result in the log; this is the only real pass or fail. The weekly run asks for it when it's due.

## Timeline (estimate, not sourced from Google)

Expect months, not weeks, and longer while the Business Profile is suspended. Reassess 12 weeks after the Business Profile is live.
