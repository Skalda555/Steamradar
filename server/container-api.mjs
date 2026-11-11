import { readFile } from "node:fs/promises"
import { createApiServer } from "./api.mjs"

for (const [name, fileName] of [
  ["STEAMRADAR_IMPORT_TOKEN", "STEAMRADAR_IMPORT_TOKEN_FILE"],
  ["GGDEALS_API_KEY", "GGDEALS_API_KEY_FILE"],
  ["STEAM_AUTH_SIGNING_SECRET", "STEAM_AUTH_SIGNING_SECRET_FILE"],
  ["STEAM_WEB_API_KEY", "STEAM_WEB_API_KEY_FILE"],
]) {
  const path = process.env[fileName]
  if (path) {
    try {
      process.env[name] = (await readFile(path, "utf8")).replace(/\r?\n$/, "")
    } catch (error) {
      if (name === "STEAMRADAR_IMPORT_TOKEN" || name === "STEAM_AUTH_SIGNING_SECRET") {
        console.error(`${fileName} is not readable.`)
        process.exit(1)
      }
      console.warn(`${fileName} is not readable; the optional integration will remain disabled.`)
    }
  }
}

if ((process.env.STEAMRADAR_IMPORT_TOKEN ?? "").length < 32) {
  console.error("STEAMRADAR_IMPORT_TOKEN must contain at least 32 characters.")
  process.exit(1)
}
if ((process.env.STEAM_AUTH_SIGNING_SECRET ?? "").length < 32) {
  console.error("STEAM_AUTH_SIGNING_SECRET must contain at least 32 characters.")
  process.exit(1)
}

const server = createApiServer({ autoRefresh: true })
const port = Number(process.env.PORT ?? 3001)
server.listen(port, "127.0.0.1", () => {
  console.info(JSON.stringify({ event: "api_listening", host: "127.0.0.1", port }))
})
server.on("error", error => {
  console.error(JSON.stringify({ event: "api_listen_failed", code: error.code ?? "unknown" }))
  process.exit(1)
})
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.info(JSON.stringify({ event: "api_shutdown", signal }))
    server.close(() => process.exit(0))
  })
}
