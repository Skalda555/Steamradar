import type { Filters, Profile } from "./types"

export type GenreOption = {
  key: string
  label: string
}

/** Genre filter options. Keys match the normalized Steam catalog metadata. */
export const GENRE_OPTIONS: GenreOption[] = [
  { key: "rpg", label: "RPG" },
  { key: "tactical_rpg", label: "Taktické RPG" },
  { key: "strategy", label: "Strategie" },
  { key: "turn_based_strategy", label: "Tahové strategie" },
  { key: "turn_based_tactics", label: "Tahové taktiky" },
  { key: "crpg", label: "CRPG" },
  { key: "action_rpg", label: "Akční RPG" },
  { key: "adventure", label: "Adventury" },
  { key: "simulation", label: "Simulátory" },
  { key: "survival", label: "Survival" },
  { key: "open_world", label: "Otevřený svět" },
  { key: "squad_tactics", label: "Týmové taktiky" },
  { key: "management", label: "Strategický management" },
  { key: "indie", label: "Indie" },
  { key: "action", label: "Akční" },
  { key: "mmo", label: "MMO" },
]

export function genreLabel(key: string): string {
  return GENRE_OPTIONS.find((option) => option.key === key)?.label ?? key
}

export type ExclusionOption = {
  key: string
  label: string
  hint?: string
}

export const EXCLUSION_OPTIONS: ExclusionOption[] = [
  { key: "soulslike", label: "Soulslike" },
  { key: "hard", label: "Extrémně obtížné hry", hint: "Odhad podle tagů, nemusí být přesné" },
  { key: "time_pressure", label: "Hry s časovým tlakem", hint: "Odhad podle tagů" },
  { key: "competitive", label: "Kompetitivní multiplayer" },
  { key: "early_access", label: "Early Access" },
  { key: "free_to_play", label: "Free-to-play" },
  { key: "vr_only", label: "Pouze VR" },
  { key: "soundtrack", label: "Soundtracky" },
  { key: "software", label: "Nezávislý software" },
]

export type PreferenceOption = {
  key: string
  label: string
  tags: string[]
  genres: string[]
}

export const GENRE_PREFERENCES: PreferenceOption[] = [
  { key: "tactical_rpg", label: "Taktické RPG", tags: ["Tactical RPG"], genres: ["tactical_rpg"] },
  {
    key: "turn_based_tactics",
    label: "Tahové taktiky",
    tags: ["Turn-Based Tactics", "Turn-Based Combat"],
    genres: ["turn_based_tactics"],
  },
  {
    key: "turn_based_strategy",
    label: "Tahové strategie",
    tags: ["Turn-Based Strategy", "4X"],
    genres: ["turn_based_strategy"],
  },
  { key: "crpg", label: "CRPG", tags: ["CRPG"], genres: ["crpg"] },
  {
    key: "squad_tactics",
    label: "Týmové taktiky",
    tags: ["Squad-Based Tactics", "Tactical"],
    genres: ["squad_tactics"],
  },
  {
    key: "story_rpg",
    label: "Příběhové RPG",
    tags: ["Story Rich", "RPG"],
    genres: ["rpg", "story_rich"],
  },
  {
    key: "open_world_rpg",
    label: "RPG s otevřeným světem",
    tags: ["Open World"],
    genres: ["open_world", "rpg"],
  },
  { key: "exploration", label: "Průzkum", tags: ["Exploration"], genres: ["exploration"] },
  {
    key: "management",
    label: "Strategický management",
    tags: ["Management", "Base Building"],
    genres: ["management"],
  },
  { key: "action_rpg", label: "Akční RPG", tags: ["Action RPG"], genres: ["action_rpg"] },
  { key: "strategy", label: "Strategie", tags: ["Strategy"], genres: ["strategy"] },
  { key: "adventure", label: "Adventury", tags: ["Adventure"], genres: ["adventure"] },
  { key: "survival", label: "Survival", tags: ["Survival"], genres: ["survival"] },
  { key: "simulation", label: "Simulátory", tags: ["Simulation"], genres: ["simulation"] },
]

export const GAMEPLAY_PREFERENCES: PreferenceOption[] = [
  {
    key: "tactical_combat",
    label: "Taktické souboje",
    tags: ["Tactical", "Turn-Based Combat", "Tactical RPG"],
    genres: [],
  },
  {
    key: "character_progression",
    label: "Vývoj postav",
    tags: ["RPG", "Character Customization", "Party-Based RPG"],
    genres: ["rpg"],
  },
  {
    key: "combat_depth",
    label: "Zajímavé soubojové mechaniky",
    tags: ["Turn-Based Combat", "Combat", "Tactical"],
    genres: [],
  },
  { key: "exploration", label: "Průzkum", tags: ["Exploration"], genres: ["open_world"] },
  {
    key: "meaningful_choices",
    label: "Smysluplná rozhodnutí",
    tags: ["Choices Matter", "Multiple Endings"],
    genres: [],
  },
  {
    key: "single_player",
    label: "Single-player",
    tags: ["Singleplayer"],
    genres: [],
  },
  {
    key: "adjustable_difficulty",
    label: "Nastavitelná obtížnost",
    tags: [],
    genres: [],
  },
  {
    key: "production_quality",
    label: "Kvalitní produkce",
    tags: ["Great Soundtrack", "Atmospheric"],
    genres: [],
  },
  {
    key: "fair_progression",
    label: "Rozumný postup bez grindingu",
    tags: [],
    genres: [],
  },
]

export type NegativeOption = {
  key: string
  label: string
  tags: string[]
  genres: string[]
}

export const STRONG_NEGATIVES: NegativeOption[] = [
  { key: "soulslike", label: "Soulslike hratelnost", tags: ["Souls-like"], genres: ["soulslike"] },
  { key: "classic", label: "Klasické hry", tags: ["Classic"], genres: [] },
  { key: "racing", label: "Závodní hry", tags: ["Racing"], genres: ["racing"] },
  { key: "sports", label: "Sportovní hry", tags: ["Sports"], genres: ["sports"] },
  {
    key: "punishing_difficulty",
    label: "Trestající obtížnost",
    tags: ["Difficult", "Permadeath"],
    genres: [],
  },
  {
    key: "time_pressure",
    label: "Nadměrný časový tlak",
    tags: ["Time Attack", "Time Management"],
    genres: [],
  },
  {
    key: "forced_multiplayer",
    label: "Povinný kompetitivní multiplayer",
    tags: ["PvP", "Competitive", "Massively Multiplayer"],
    genres: ["mmo"],
  },
  { key: "extreme_grind", label: "Extrémní grinding", tags: ["Grinding"], genres: [] },
  { key: "card_games", label: "Karetní hry", tags: ["Card Game", "Deckbuilding", "Card Battler"], genres: [] },
  { key: "pixel_graphics", label: "Pixelové hry", tags: ["Pixel Graphics"], genres: [] },
  { key: "board_games", label: "Stolní hry", tags: ["Board Game", "Tabletop"], genres: [] },
  { key: "roguelite", label: "Roguelite", tags: ["Roguelite"], genres: [] },
  { key: "roguelike", label: "Roguelike", tags: ["Roguelike"], genres: [] },
  { key: "casual", label: "Nenáročné", tags: ["Casual"], genres: ["casual"] },
  { key: "two_dimensional", label: "2D", tags: ["2D"], genres: [] },
  { key: "anime", label: "Anime", tags: ["Anime"], genres: [] },
  { key: "family_friendly", label: "Pro celou rodinu", tags: ["Family Friendly"], genres: [] },
  { key: "relaxing", label: "Pohodové", tags: ["Relaxing", "Cozy"], genres: [] },
  { key: "dialogue_focused", label: "S důrazem na dialogy", tags: ["Dialogue", "Conversation", "Interactive Fiction"], genres: [] },
  { key: "psychological_horror", label: "Psychologické horory", tags: ["Psychological Horror"], genres: [] },
  { key: "walking_simulator", label: "Simulátory chůze", tags: ["Walking Simulator"], genres: [] },
  { key: "puzzle_games", label: "Logické hry", tags: ["Puzzle", "Logic"], genres: [] },
  { key: "retro", label: "Retro", tags: ["Retro"], genres: [] },
]

export const MODERATE_NEGATIVES: NegativeOption[] = [
  {
    key: "dialogue_heavy",
    label: "Nadměrné dialogy bez hratelnosti",
    tags: ["Visual Novel", "Text-Based", "Interactive Fiction"],
    genres: [],
  },
  { key: "text_heavy", label: "Velmi textově náročné hry", tags: ["Text-Based"], genres: [] },
  {
    key: "unpolished_early_access",
    label: "Nedotažený Early Access",
    tags: ["Early Access"],
    genres: ["early_access"],
  },
]

export const REFERENCE_GAMES = [
  "Jagged Alliance 3",
  "XCOM 2",
  "Baldur's Gate 3",
  "Kingdom Come: Deliverance II",
]

export const DEFAULT_PROFILE: Profile = {
  strongGenres: [
    "tactical_rpg",
    "turn_based_tactics",
    "turn_based_strategy",
    "crpg",
    "squad_tactics",
  ],
  moderateGenres: [
    "story_rpg",
    "open_world_rpg",
    "exploration",
    "management",
    "action_rpg",
  ],
  gameplayElements: [
    "tactical_combat",
    "character_progression",
    "combat_depth",
    "exploration",
    "meaningful_choices",
    "single_player",
    "adjustable_difficulty",
    "production_quality",
    "fair_progression",
  ],
  strongNegatives: [
    "soulslike",
    "classic",
    "racing",
    "sports",
    "punishing_difficulty",
    "time_pressure",
    "forced_multiplayer",
    "extreme_grind",
  ],
  moderateNegatives: [
    "dialogue_heavy",
    "text_heavy",
    "unpolished_early_access",
  ],
  referenceGames: REFERENCE_GAMES,
}

export const SORT_OPTIONS = [
  { key: "match", label: "Nejlepší shoda" },
  { key: "discount", label: "Nejvyšší sleva" },
  { key: "price", label: "Nejnižší cena" },
  { key: "review", label: "Nejvyšší hodnocení" },
  { key: "newest", label: "Nejnovější vydání" },
  { key: "newDeals", label: "Nově nalezené slevy" },
] as const

export const DEFAULT_FILTERS: Filters = {
  search: "",
  minDiscount: 0,
  maxPrice: null,
  minReviewPercent: 0,
  minMetacritic: 0,
  minReviewCount: 0,
  genres: [],
  excludedGenres: [],
  exclusions: [],
  releaseYearFrom: null,
  releaseYearTo: null,
  platforms: [],
  minMatch: 0,
  onlyWatchlist: false,
  onlyNew: false,
  sort: "match",
}
