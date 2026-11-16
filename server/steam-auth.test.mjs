import assert from "node:assert/strict"
import test from "node:test"
import { createSession, handleSteamAuth, readSession } from "./steam-auth.mjs"

const env = {
  STEAMRADAR_PUBLIC_URL: "https://radar.example",
  STEAMRADAR_PUBLIC_API_URL: "https://api.example",
  STEAMRADAR_CORS_ORIGINS: "https://radar.example",
  STEAM_AUTH_SIGNING_SECRET: "a-long-test-only-signing-secret-value",
}
const steamId = "76561198000000000"

test("Steam sessions are signed, expire, and reject tampering", () => {
  const token = createSession(steamId, env, 1000)
  assert.equal(readSession(token, env, 2000), steamId)
  assert.equal(readSession(token, env, 1000 + 6 * 60 * 60 * 1000), null)
  assert.equal(readSession(`${token.slice(0, -1)}x`, env, 2000), null)
  assert.equal(readSession(token, { ...env, STEAM_AUTH_SIGNING_SECRET: "another-long-test-secret-which-differs" }, 2000), null)
})

test("Steam OpenID has a fixed callback and uses a short-lived HttpOnly state cookie", async () => {
  const response = await handleSteamAuth(new Request("https://api.example/steam/login?next=https://evil.example", {
    headers: { origin: "https://radar.example" },
  }), { env })
  assert.equal(response.status, 302)
  const destination = new URL(response.headers.get("location"))
  assert.equal(destination.origin, "https://steamcommunity.com")
  const returnTo = new URL(destination.searchParams.get("openid.return_to"))
  assert.equal(returnTo.origin, "https://api.example")
  assert.match(returnTo.searchParams.get("state"), /\.w$/)
  assert.match(response.headers.get("set-cookie"), /HttpOnly; SameSite=Lax; Secure/)
})

test("Steam callback verifies OpenID and returns the signed session in a URL fragment", async () => {
  const login = await handleSteamAuth(new Request("https://api.example/steam/login?next=radar"), { env })
  const loginUrl = new URL(login.headers.get("location"))
  const callback = new URL(loginUrl.searchParams.get("openid.return_to"))
  const state = callback.searchParams.get("state")
  const returnTo = callback.toString()
  for (const [key, value] of Object.entries({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.return_to": returnTo,
    "openid.identity": `https://steamcommunity.com/openid/id/${steamId}`,
    "openid.claimed_id": `https://steamcommunity.com/openid/id/${steamId}`,
  })) callback.searchParams.set(key, value)

  const response = await handleSteamAuth(new Request(callback, {
    headers: { cookie: `steamradar_openid_state=${state}` },
  }), { env, fetchImpl: async () => new Response("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n") })
  assert.equal(response.status, 303)
  const target = new URL(response.headers.get("location"))
  assert.equal(target.origin, "https://radar.example")
  assert.equal(target.pathname, "/osobni-radar")
  const token = new URLSearchParams(target.hash.slice(1)).get("steam_session")
  assert.equal(readSession(token, env), steamId)
})

test("fixed Steam account is available without OpenID and loads its public library", async () => {
  const fixedId = "76561197990488044"
  const me = await handleSteamAuth(new Request("https://api.example/steam/me"), { env })
  assert.equal(me.status, 200)
  assert.deepEqual(await me.json(), { steamId: fixedId, fixed: true })

  let requestedUrl
  const owned = await handleSteamAuth(new Request("https://api.example/steam/owned"), {
    env: { ...env, STEAM_WEB_API_KEY: "test-key" },
    fetchImpl: async (url) => {
      requestedUrl = new URL(url)
      return Response.json({ response: { game_count: 1, games: [{ appid: 13260, playtime_forever: 12 }] } })
    },
  })
  assert.equal(owned.status, 200)
  assert.equal(requestedUrl.searchParams.get("steamid"), fixedId)
  assert.deepEqual((await owned.json()).games, [{ appid: 13260, playtimeMinutes: 12 }])
})
