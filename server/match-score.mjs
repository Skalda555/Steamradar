// Kept aligned with src/lib/preferences.ts and src/lib/match.ts.
const genres = {
  tactical_rpg: { tags: ["Tactical RPG"], genres: ["tactical_rpg"] },
  turn_based_tactics: { tags: ["Turn-Based Tactics", "Turn-Based Combat"], genres: ["turn_based_tactics"] },
  turn_based_strategy: { tags: ["Turn-Based Strategy", "4X"], genres: ["turn_based_strategy"] },
  crpg: { tags: ["CRPG"], genres: ["crpg"] },
  squad_tactics: { tags: ["Squad-Based Tactics", "Tactical"], genres: ["squad_tactics"] },
  story_rpg: { tags: ["Story Rich", "RPG"], genres: ["rpg", "story_rich"] },
  open_world_rpg: { tags: ["Open World"], genres: ["open_world", "rpg"] },
  exploration: { tags: ["Exploration"], genres: ["exploration"] },
  management: { tags: ["Management", "Base Building"], genres: ["management"] },
  action_rpg: { tags: ["Action RPG"], genres: ["action_rpg"] },
  strategy: { tags: ["Strategy"], genres: ["strategy"] },
  adventure: { tags: ["Adventure"], genres: ["adventure"] },
  survival: { tags: ["Survival"], genres: ["survival"] },
  simulation: { tags: ["Simulation"], genres: ["simulation"] },
}

const gameplay = {
  tactical_combat: { tags: ["Tactical", "Turn-Based Combat", "Tactical RPG"], genres: [] },
  character_progression: { tags: ["RPG", "Character Customization", "Party-Based RPG"], genres: ["rpg"] },
  combat_depth: { tags: ["Turn-Based Combat", "Combat", "Tactical"], genres: [] },
  exploration: { tags: ["Exploration"], genres: ["open_world"] },
  meaningful_choices: { tags: ["Choices Matter", "Multiple Endings"], genres: [] },
  single_player: { tags: ["Singleplayer"], genres: [] },
  adjustable_difficulty: { tags: [], genres: [] },
  production_quality: { tags: ["Great Soundtrack", "Atmospheric"], genres: [] },
  fair_progression: { tags: [], genres: [] },
}

const strongNegatives = {
  soulslike: { tags: ["Souls-like"], genres: ["soulslike"] },
  punishing_difficulty: { tags: ["Difficult", "Permadeath"], genres: [] },
  time_pressure: { tags: ["Time Attack", "Time Management"], genres: [] },
  forced_multiplayer: { tags: ["PvP", "Competitive", "Massively Multiplayer"], genres: ["mmo"] },
  extreme_grind: { tags: ["Grinding"], genres: [] },
  card_games: { tags: ["Card Game", "Deckbuilding", "Card Battler"], genres: [] },
  pixel_graphics: { tags: ["Pixel Graphics"], genres: [] },
  board_games: { tags: ["Board Game", "Tabletop"], genres: [] },
  roguelite: { tags: ["Roguelite"], genres: [] },
  roguelike: { tags: ["Roguelike"], genres: [] },
  casual: { tags: ["Casual"], genres: ["casual"] },
  two_dimensional: { tags: ["2D"], genres: [] },
  anime: { tags: ["Anime"], genres: [] },
  family_friendly: { tags: ["Family Friendly"], genres: [] },
  relaxing: { tags: ["Relaxing", "Cozy"], genres: [] },
  dialogue_focused: { tags: ["Dialogue", "Conversation", "Interactive Fiction"], genres: [] },
  psychological_horror: { tags: ["Psychological Horror"], genres: [] },
  walking_simulator: { tags: ["Walking Simulator"], genres: [] },
  puzzle_games: { tags: ["Puzzle", "Logic"], genres: [] },
  retro: { tags: ["Retro"], genres: [] },
}

const moderateNegatives = {
  dialogue_heavy: { tags: ["Visual Novel", "Text-Based", "Interactive Fiction"], genres: [] },
  text_heavy: { tags: ["Text-Based"], genres: [] },
  unpolished_early_access: { tags: ["Early Access"], genres: ["early_access"] },
}

export function scoreGame(game, profile) {
  if (!game.tags?.length && !game.genres?.length) return null
  const gameTags = new Set((game.tags ?? []).map((tag) => tag.toLowerCase()))
  const gameGenres = new Set(game.genres ?? [])
  const matches = (option) => option.tags.some((tag) => gameTags.has(tag.toLowerCase()))
    || option.genres.some((genre) => gameGenres.has(genre))
  let genreRaw = 0
  for (const key of profile.strongGenres) if (genres[key] && matches(genres[key])) genreRaw += 1
  for (const key of profile.moderateGenres) if (genres[key] && matches(genres[key])) genreRaw += 0.55
  const genreScore = Math.min(1, genreRaw / 2) * 30

  let gameplayMatches = 0
  for (const key of profile.gameplayElements) {
    const option = gameplay[key]
    if (option && (option.tags.length || option.genres.length) && matches(option)) gameplayMatches += 1
  }
  const gameplayScore = Math.min(1, gameplayMatches / 4) * 25
  const reviewPercent = game.review_percent ?? game.reviewPercent ?? null
  const reviewCount = game.review_count ?? game.reviewCount ?? 0
  const weight = Math.min(1, reviewCount / 400)
  const effectiveReview = reviewPercent === null ? null : reviewPercent * weight + 65 * (1 - weight)
  const reviewScore = effectiveReview === null ? 8 : effectiveReview / 100 * 20
  const discount = game.discount_percent ?? game.discountPercent ?? 0
  const finalPrice = game.price_final_cents ?? game.priceFinal ?? null
  const priceMajor = finalPrice === null ? null : finalPrice / 100
  let cheapPoints = 0
  if (priceMajor !== null) {
    if (priceMajor <= 5) cheapPoints = 4
    else if (priceMajor <= 10) cheapPoints = 3
    else if (priceMajor <= 20) cheapPoints = 2
    else if (priceMajor <= 30) cheapPoints = 1
  }
  const priceScore = Math.min(10, Math.min(1, discount / 80) * 6 + cheapPoints)

  let penalty = 0
  for (const key of profile.strongNegatives) if (strongNegatives[key] && matches(strongNegatives[key])) penalty += 12
  for (const key of profile.moderateNegatives) if (moderateNegatives[key] && matches(moderateNegatives[key])) penalty += 4
  const preferenceScore = Math.max(0, 15 - penalty * 0.4)

  const ranked = game.tagSource === "steam-store-browse" || game.tag_source === "steam-store-browse"
    ? game.steamTagWeights ?? game.steam_tag_weights ?? [] : []
  const rank = (name) => ranked.find((tag) => tag.name.toLowerCase() === name.toLowerCase())?.rank ?? 99
  const tacticalKeys = ["tactical_rpg", "turn_based_tactics", "turn_based_strategy", "crpg", "squad_tactics"]
  let bonus = 0
  let confirmedTactical = false
  for (const key of profile.strongGenres.filter((value) => tacticalKeys.includes(value))) {
    const best = Math.min(...(genres[key]?.tags ?? []).map(rank), 99)
    if (best <= 15) confirmedTactical = true
    if (best <= 5) bonus += 5
    else if (best <= 10) bonus += 3
    else if (best <= 15) bonus += 1
  }
  let rankedPenalty = !confirmedTactical && tacticalKeys.some((key) => profile.strongGenres.includes(key)) && ranked.length ? 10 : 0
  if (profile.moderateNegatives.includes("dialogue_heavy") && Math.min(rank("Visual Novel"), rank("Interactive Fiction")) <= 5) rankedPenalty += 10
  if (profile.strongNegatives.includes("soulslike")) {
    const souls = rank("Souls-like")
    if (souls <= 5) rankedPenalty += 16
    else if (souls <= 10) rankedPenalty += 12
    else if (souls <= 15) rankedPenalty += 7
  }
  if (profile.strongNegatives.includes("punishing_difficulty") && rank("Difficult") <= 10) rankedPenalty += 6
  const calibratedGenre = Math.min(30, genreScore + Math.min(16, bonus))
  return Math.max(0, Math.min(100, Math.round(calibratedGenre + gameplayScore + reviewScore
    + preferenceScore + priceScore - Math.min(15, penalty) - rankedPenalty)))
}
