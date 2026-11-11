import { readFile } from "node:fs/promises"

const kind = process.argv[2]
if (kind !== "sample" && kind !== "full") {
  console.error("Usage: npm run catalog:sample | npm run catalog:import")
  process.exit(2)
}

const baseUrl = (process.env.STEAMRADAR_API_URL
  ?? `http://127.0.0.1:${process.env.STEAMRADAR_INTERNAL_API_PORT ?? 3001}`).replace(/\/$/, "")
let token = process.env.STEAMRADAR_IMPORT_TOKEN
if (!token && process.env.STEAMRADAR_IMPORT_TOKEN_FILE) {
  try { token = (await readFile(process.env.STEAMRADAR_IMPORT_TOKEN_FILE, "utf8")).replace(/\r?\n$/, "") }
  catch { /* Report the same configuration error below without exposing a path. */ }
}
if (!token) {
  console.error("Set STEAMRADAR_IMPORT_TOKEN before starting the API and CLI.")
  process.exit(2)
}
if (token.length < 32) {
  console.error("STEAMRADAR_IMPORT_TOKEN must contain at least 32 characters.")
  process.exit(2)
}

const start = await fetch(`${baseUrl}/api/import/${kind}`, {
  method: "POST",
  headers: { "x-import-token": token },
})
if (!start.ok && start.status !== 202) {
  console.error(await start.text())
  process.exit(1)
}
console.log(await start.text())

for (;;) {
  await new Promise((resolve) => setTimeout(resolve, 5000))
  const response = await fetch(`${baseUrl}/api/import/status`)
  if (!response.ok) throw new Error(`Import status returned HTTP ${response.status}`)
  const status = await response.json()
  console.log(JSON.stringify(status))
  if (status.running) continue
  if (kind === "sample" && status.state === "sample-complete") process.exit(0)
  if (kind === "full" && status.state === "complete") process.exit(0)
  process.exit(1)
}
