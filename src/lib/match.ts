import {
  GAMEPLAY_PREFERENCES,
  GENRE_PREFERENCES,
  MODERATE_NEGATIVES,
  STRONG_NEGATIVES,
  type NegativeOption,
  type PreferenceOption,
} from "./preferences"
import type { Game, Profile } from "./types"

export type Confidence = "Vysoká" | "Střední" | "Nízká"

export type MatchResult = {
  score: number | null
  confidence: Confidence
  summary: string
  positives: string[]
  drawbacks: string[]
  unknown: string[]
  breakdown: {
    genre: number
    gameplay: number
    review: number
    preference: number
    price: number
    penalties: number
  }
}

const WEIGHTS = {
  genre: 30,
  gameplay: 25,
  review: 20,
  preference: 15,
  price: 10,
}

function hasTag(game: Game, tag: string): boolean {
  return game.tags.some((value) => value.toLowerCase() === tag.toLowerCase())
}

function matchesOption(game: Game, option: PreferenceOption): boolean {
  if (option.tags.some((tag) => hasTag(game, tag))) return true
  return option.genres.some((genre) => game.genres.includes(genre))
}

function matchesNegative(game: Game, option: NegativeOption): "confirmed" | "likely" | "none" {
  if (option.tags.some((tag) => hasTag(game, tag))) return "confirmed"
  if (option.genres.some((genre) => game.genres.includes(genre))) return "confirmed"
  return "none"
}

function optionLabel(key: string, list: PreferenceOption[]): string {
  return list.find((option) => option.key === key)?.label ?? key
}

function reviewQuality(game: Game): { points: number; available: boolean; effective: number | null } {
  if (game.reviewPercent === null) return { points: WEIGHTS.review * 0.4, available: false, effective: null }
  const count = game.reviewCount ?? 0
  // Shrink toward a neutral 65 % when the sample is small.
  const weight = Math.min(1, count / 400)
  const effective = game.reviewPercent * weight + 65 * (1 - weight)
  const points = (effective / 100) * WEIGHTS.review
  return { points, available: true, effective }
}

function pricePoints(game: Game): number {
  const discountPart = Math.min(1, game.discountPercent / 80) * 6
  const price = game.priceFinal
  if (price === null) return discountPart
  const major = price / 100
  let cheapPart = 0
  if (major <= 5) cheapPart = 4
  else if (major <= 10) cheapPart = 3
  else if (major <= 20) cheapPart = 2
  else if (major <= 30) cheapPart = 1
  return Math.min(WEIGHTS.price, discountPart + cheapPart)
}

/**
 * Steam tag prominence is expressed as an ordinal within each game.
 * Absolute vote weights must NEVER be compared across titles.
 */
function rankedTagScore(game: Game, profile: Profile): { bonus: number; penalty: number } {
  const verified = game.steamTagWeights
  if (!verified?.length || game.tagSource !== "steam-store-browse") return { bonus: 0, penalty: 0 }
  const rank = (name: string) => verified.find(tag => tag.name.toLowerCase() === name.toLowerCase())?.rank ?? 99
  let bonus = 0
  let confirmedTactical = false
  const tacticalKeys = ["tactical_rpg", "turn_based_tactics", "turn_based_strategy", "crpg", "squad_tactics"]
  for (const key of profile.strongGenres.filter(k => tacticalKeys.includes(k))) {
    const option = GENRE_PREFERENCES.find(p=>p.key === key)
    if (!option) continue
    const best = Math.min(...option.tags.map(rank), 99)
    if (best <= 15) confirmedTactical = true
    if (best <= 5) bonus += 5
    else if (best <= 10) bonus += 3
    else if (best <= 15) bonus += 1
  }
  // With verified community tags, broad RPG/action overlap is not enough to
  // claim a strong tactical match when no preferred tactical signal exists.
  let penalty = !confirmedTactical && profile.strongGenres.some(k=>tacticalKeys.includes(k)) ? 10 : 0
  if (profile.moderateNegatives.includes("dialogue_heavy") &&
      Math.min(rank("Visual Novel"),rank("Interactive Fiction")) <= 5) penalty += 10
  if (profile.strongNegatives.includes("soulslike")) {
    const souls = rank("Souls-like")
    if (souls <= 5) penalty += 16
    else if (souls <= 10) penalty += 12
    else if (souls <= 15) penalty += 7
  }
  if (profile.strongNegatives.includes("punishing_difficulty") && rank("Difficult") <= 10) penalty += 6
  return {bonus: Math.min(16,bonus),penalty}
}

export function scoreGame(game: Game, profile: Profile): MatchResult {
  const hasMatchMetadata = game.tags.length > 0 || game.genres.length > 0
  const positives: string[] = []
  const drawbacks: string[] = []
  const unknown: string[] = []

  /* Genre compatibility (30 %) */
  let genreRaw = 0
  for (const key of profile.strongGenres) {
    const option = GENRE_PREFERENCES.find((entry) => entry.key === key)
    if (option && matchesOption(game, option)) {
      genreRaw += 1
      positives.push(option.label.toLowerCase())
    }
  }
  for (const key of profile.moderateGenres) {
    const option = GENRE_PREFERENCES.find((entry) => entry.key === key)
    if (option && matchesOption(game, option)) {
      genreRaw += 0.55
      positives.push(option.label.toLowerCase())
    }
  }
  const genreScore = Math.min(1, genreRaw / 2) * WEIGHTS.genre

  /* Gameplay compatibility (25 %) */
  let gameplayMatches = 0
  for (const key of profile.gameplayElements) {
    const option = GAMEPLAY_PREFERENCES.find((entry) => entry.key === key)
    if (!option) continue
    if (option.tags.length === 0 && option.genres.length === 0) {
      unknown.push(option.label)
      continue
    }
    if (matchesOption(game, option)) {
      gameplayMatches += 1
      positives.push(option.label.toLowerCase())
    }
  }
  const gameplayScore = Math.min(1, gameplayMatches / 4) * WEIGHTS.gameplay

  /* Review quality (20 %) */
  const review = reviewQuality(game)
  if (!review.available) unknown.push("hodnocení Steamu")
  if (!hasMatchMetadata) unknown.push("žánry a Steam tagy")

  /* Personal preferences (15 %) with penalties for strong negatives */
  let penalty = 0
  let preferenceScore = WEIGHTS.preference
  for (const key of profile.strongNegatives) {
    const option = STRONG_NEGATIVES.find((entry) => entry.key === key)
    if (!option) continue
    const hit = matchesNegative(game, option)
    if (hit === "confirmed") {
      penalty += 12
      drawbacks.push(option.label.toLowerCase())
    }
  }
  for (const key of profile.moderateNegatives) {
    const option = MODERATE_NEGATIVES.find((entry) => entry.key === key)
    if (!option) continue
    const hit = matchesNegative(game, option)
    if (hit === "confirmed") {
      penalty += 4
      drawbacks.push(option.label.toLowerCase())
    }
  }
  preferenceScore = Math.max(0, preferenceScore - penalty * 0.4)
  const extraPenalty = Math.min(15, penalty)

  const priceScore = pricePoints(game)

  const evidence = rankedTagScore(game, profile)
  // Ranked tags refine the existing 30-point genre category rather than
  // creating a bonus beyond the original 100-point scoring budget.
  const calibratedGenre = Math.min(WEIGHTS.genre, genreScore + evidence.bonus)
  const total =
    calibratedGenre + gameplayScore + review.points + preferenceScore + priceScore - extraPenalty - evidence.penalty
  const score = hasMatchMetadata ? Math.max(0, Math.min(100, Math.round(total))) : null

  /* Confidence from how much metadata actually exists */
  let metadataSignals = 0
  if (game.tags.length >= 8) metadataSignals += 2
  else if (game.tags.length > 0) metadataSignals += 1
  if (game.genres.length > 0) metadataSignals += 1
  if (game.reviewPercent !== null) metadataSignals += 1
  if (game.shortDescription || game.descriptionAvailable) metadataSignals += 1
  const confidence: Confidence = !hasMatchMetadata
    ? "Nízká"
    : metadataSignals >= 4 ? "Vysoká" : metadataSignals >= 2 ? "Střední" : "Nízká"

  /* Explanation, evidence only */
  const uniquePositives = [...new Set(positives)].slice(0, 4)
  const band = score === null
    ? "Shoda neověřena"
    : score >= 80
      ? "Výborná shoda"
      : score >= 65
        ? "Dobrá shoda"
        : score >= 45
          ? "Průměrná shoda"
          : "Nízká shoda"

  const parts: string[] = []
  if (uniquePositives.length > 0) {
    parts.push(`${band}: ${uniquePositives.join(", ")}`)
  } else {
    parts.push(`${band}: metadata neobsahují výrazný průnik s vašimi preferencemi`)
  }
  if (review.effective !== null) {
    parts.push(
      `hodnocení Steamu ${game.reviewPercent} %${
        game.reviewCount ? ` (${new Intl.NumberFormat("cs-CZ").format(game.reviewCount)} recenzí)` : ""
      }`,
    )
  }
  let summary = score === null
    ? "Match Score není k dispozici: chybí žánry a Steam tagy."
    : `${parts.join("; ")}.`
  if (drawbacks.length > 0) {
    summary += ` Možná nevýhoda: ${[...new Set(drawbacks)].join(", ")}.`
  }
  if (unknown.length > 0) {
    summary += ` Nelze spolehlivě určit: ${[...new Set(unknown)].join(", ")}.`
  }

  return {
    score,
    confidence,
    summary,
    positives: uniquePositives,
    drawbacks: [...new Set(drawbacks)],
    unknown: [...new Set(unknown)],
    breakdown: {
      genre: Math.round(calibratedGenre * 10) / 10,
      gameplay: Math.round(gameplayScore * 10) / 10,
      review: Math.round(review.points * 10) / 10,
      preference: Math.round(preferenceScore * 10) / 10,
      price: Math.round(priceScore * 10) / 10,
      penalties: -(extraPenalty + evidence.penalty),
    },
  }
}

export function labelForGameplay(key: string): string {
  return optionLabel(key, GAMEPLAY_PREFERENCES)
}
