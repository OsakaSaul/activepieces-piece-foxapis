# FoxAPIs for Activepieces

A custom Activepieces piece with nine FoxAPIs actions: enrich a person, find a work email, list Form D raises, list layoff records, get executive changes, check vendor risk, get ownership, and two free actions (find Form D filings, find WARN notices). Credits per action are in each action's description. Get a free key at https://foxapis.com/trial?ref=gh-activepieces.

Install on a self-hosted Activepieces: add the npm package `activepieces-piece-foxapis` (Settings, Pieces, Install piece, npm). Free Cloud plans cannot install custom pieces; this is for self-hosters.

Actions are generated from `src/lib/catalog.json`, which comes from the live FoxAPIs OpenAPI and price list. MIT licence.
