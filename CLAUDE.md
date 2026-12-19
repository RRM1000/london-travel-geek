# London Travel Geek

Writing rules for every page on the site. Follow them in every article, caption and agent brief:

@CONTENT_GUIDELINES.md

## Google Places API: never without Rob's yes

The Google Places API costs Rob real money; the free monthly allowance is often already used up.

- No agent or sub-agent calls the Places API (Text Search, Place Details, Place Photos, or any script that does, such as `scripts/enrich.mjs` or `scripts/db/fill-websites-google.mjs`). Agent briefs say so.
- Only the main session runs it, and only after Rob says yes to that specific run.
- Before asking, start with "⚠️ This uses the Google Places API" and give the number of calls, the SKU and the worst-case cost assuming no free allowance is left. Never call a run free.
- Afterwards, report the calls actually made and the worst-case charge.

Other APIs (Claude, Gemini) are small and don't need this.
