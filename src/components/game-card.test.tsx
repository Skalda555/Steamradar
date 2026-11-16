import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { GameCard } from "./game-card"
import { UserDataProvider } from "../lib/user-store"
import type { Game } from "../lib/types"
import type { MatchResult } from "../lib/match"

const game = {
  appid: 228200,
  name: "Company of Heroes",
  headerImage: null,
  steamUrl: "https://store.steampowered.com/app/228200/",
  currency: "EUR",
  priceFinal: 279,
  priceInitial: 1399,
  priceFinalText: null,
  priceInitialText: null,
  discountPercent: 80,
  genres: [],
  genreLabels: [],
  tags: [],
  reviewPercent: null,
  reviewCount: null,
  metacriticScore: null,
  platforms: [],
} as Game

const match = {
  score: 99,
  confidence: "Vysoká",
  summary: "",
  positives: [],
  drawbacks: [],
  unknown: [],
  breakdown: { genre: 0, gameplay: 0, review: 0, preference: 0, price: 0, penalties: 0 },
} as MatchResult

describe("GameCard price alignment", () => {
  it("left-aligns current and original prices in one fixed-width column", () => {
    render(<UserDataProvider><GameCard game={game} match={match} watched={false} view="grid"
      onOpen={vi.fn()} onToggleWatch={vi.fn()}/></UserDataProvider>)

    const currentPrice = screen.getByText(/2,79/).parentElement
    const originalPrice = screen.getByText(/13,99/).parentElement
    expect(currentPrice).toHaveClass("w-full", "items-start", "text-left")
    expect(originalPrice).toHaveClass("w-full", "items-start", "text-left")
    expect(currentPrice?.parentElement?.parentElement).toHaveClass("w-28", "text-left")
  })
})
