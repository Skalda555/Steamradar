import test from "node:test"
import assert from "node:assert/strict"
import { scoreGame } from "./match-score.mjs"

test("server match score applies each new strong negative preference", () => {
  const profile = { strongGenres: [], moderateGenres: [], gameplayElements: [], strongNegatives: [], moderateNegatives: [] }
  for (const [key, tag] of [["card_games", "Card Game"], ["card_games", "Deckbuilding"], ["pixel_graphics", "Pixel Graphics"], ["board_games", "Board Game"], ["board_games", "Tabletop"], ["roguelite", "Roguelite"], ["roguelike", "Roguelike"], ["casual", "Casual"], ["two_dimensional", "2D"], ["anime", "Anime"], ["family_friendly", "Family Friendly"], ["relaxing", "Relaxing"], ["relaxing", "Cozy"], ["dialogue_focused", "Dialogue"], ["dialogue_focused", "Conversation"], ["psychological_horror", "Psychological Horror"], ["walking_simulator", "Walking Simulator"], ["puzzle_games", "Puzzle"], ["puzzle_games", "Logic"], ["retro", "Retro"]]) {
    const game = { tags: [tag], genres: [], reviewPercent: 90, reviewCount: 500, discountPercent: 20, priceFinal: 1000 }
    assert.ok(scoreGame(game, { ...profile, strongNegatives: [key] }) < scoreGame(game, profile), key)
  }
})
