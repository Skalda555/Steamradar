/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ResendOTP from "../ResendOTP.js";
import type * as auth from "../auth.js";
import type * as catalog_metadata from "../catalog_metadata.js";
import type * as catalog_selection from "../catalog_selection.js";
import type * as catalog_stats from "../catalog_stats.js";
import type * as cheapshark from "../cheapshark.js";
import type * as crons from "../crons.js";
import type * as featured_games from "../featured_games.js";
import type * as games from "../games.js";
import type * as ggdeals from "../ggdeals.js";
import type * as ggdeals_parse from "../ggdeals_parse.js";
import type * as http from "../http.js";
import type * as live_game_mapping from "../live_game_mapping.js";
import type * as live_store from "../live_store.js";
import type * as macaly from "../macaly.js";
import type * as marketplace_adapters from "../marketplace_adapters.js";
import type * as marketplace_pilot from "../marketplace_pilot.js";
import type * as metacritic from "../metacritic.js";
import type * as official_stores from "../official_stores.js";
import type * as price_history from "../price_history.js";
import type * as price_integrity from "../price_integrity.js";
import type * as price_retention from "../price_retention.js";
import type * as price_retention_jobs from "../price_retention_jobs.js";
import type * as reviews from "../reviews.js";
import type * as steam from "../steam.js";
import type * as steam_auth from "../steam_auth.js";
import type * as steam_login_redirect from "../steam_login_redirect.js";
import type * as steam_lookup from "../steam_lookup.js";
import type * as store_browse_metadata from "../store_browse_metadata.js";
import type * as sync from "../sync.js";
import type * as tag_pilot from "../tag_pilot.js";
import type * as tag_pilot_utils from "../tag_pilot_utils.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ResendOTP: typeof ResendOTP;
  auth: typeof auth;
  catalog_metadata: typeof catalog_metadata;
  catalog_selection: typeof catalog_selection;
  catalog_stats: typeof catalog_stats;
  cheapshark: typeof cheapshark;
  crons: typeof crons;
  featured_games: typeof featured_games;
  games: typeof games;
  ggdeals: typeof ggdeals;
  ggdeals_parse: typeof ggdeals_parse;
  http: typeof http;
  live_game_mapping: typeof live_game_mapping;
  live_store: typeof live_store;
  macaly: typeof macaly;
  marketplace_adapters: typeof marketplace_adapters;
  marketplace_pilot: typeof marketplace_pilot;
  metacritic: typeof metacritic;
  official_stores: typeof official_stores;
  price_history: typeof price_history;
  price_integrity: typeof price_integrity;
  price_retention: typeof price_retention;
  price_retention_jobs: typeof price_retention_jobs;
  reviews: typeof reviews;
  steam: typeof steam;
  steam_auth: typeof steam_auth;
  steam_login_redirect: typeof steam_login_redirect;
  steam_lookup: typeof steam_lookup;
  store_browse_metadata: typeof store_browse_metadata;
  sync: typeof sync;
  tag_pilot: typeof tag_pilot;
  tag_pilot_utils: typeof tag_pilot_utils;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
