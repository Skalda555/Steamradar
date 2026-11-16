import { spawn } from "node:child_process"
import { createServer as createNetServer } from "node:net"

const requestedApiPort = Number(process.env.STEAMRADAR_DEV_API_PORT ?? 3002)
const { port: apiPort, reuse } = await findApiPort(requestedApiPort)
const requestedUiPort = Number(process.env.STEAMRADAR_DEV_UI_PORT ?? 5173)
const uiPort = await findAvailablePort(requestedUiPort)
const apiEnv = { ...process.env, HOST: process.env.HOST ?? "127.0.0.1", PORT: String(apiPort),
  STEAMRADAR_DEV_MODE: "1",
  STEAMRADAR_PUBLIC_URL: process.env.STEAMRADAR_PUBLIC_URL ?? `http://localhost:${uiPort}`,
  STEAMRADAR_CORS_ORIGINS: process.env.STEAMRADAR_CORS_ORIGINS ?? `http://localhost:${uiPort},http://127.0.0.1:${uiPort}` }
const uiEnv = { ...process.env, VITE_STEAMRADAR_API_URL: process.env.VITE_STEAMRADAR_API_URL ?? `http://127.0.0.1:${apiPort}` }
let stopping = false
const children = []

if (reuse) {
  console.info(`Používám již spuštěné kompatibilní SteamRadar API na portu ${apiPort}.`)
} else {
  if (apiPort !== requestedApiPort) console.warn(`Port ${requestedApiPort} obsazuje starší nebo jiné API; nové SteamRadar API spouštím na portu ${apiPort}.`)
  children.push(spawn(process.execPath, ["--env-file-if-exists=.env", "server/main.mjs"], { env: apiEnv, stdio: "inherit" }))
}
children.push(spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "0.0.0.0", "--port", String(uiPort), "--strictPort"], { env: uiEnv, stdio: "inherit" }))

for (const child of children) {
  child.on("error", (error) => {
    console.error(`SteamRadar se nepodařilo spustit: ${error.message}`)
    shutdown(1)
  })
  child.on("exit", (code, signal) => {
    if (!stopping) shutdown(code ?? (signal ? 1 : 0))
  })
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => shutdown(0))

if (uiPort !== requestedUiPort) console.warn(`Port ${requestedUiPort} už používá jiný frontend; nové UI spouštím na portu ${uiPort}.`)
console.info(`Spouštím SteamRadar API na portu ${apiPort} a frontend na http://localhost:${uiPort}`)

async function findApiPort(startPort) {
  if (!Number.isInteger(startPort) || startPort < 1024 || startPort > 65500) throw new Error("Neplatný STEAMRADAR_DEV_API_PORT.")
  for (let port = startPort; port < Math.min(startPort + 100, 65536); port++) {
    if (await isApiRunning(port)) return { port, reuse: true }
    if (await isPortAvailable(port)) return { port, reuse: false }
  }
  throw new Error(`Nenašel jsem volný port pro SteamRadar API od ${startPort}.`)
}

async function isApiRunning(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(700) })
    if (!response.ok) return false
    const health = await response.json()
    return health.ok === true && health.apiVersion === 4
  } catch { return false }
}

function isPortAvailable(port) {
  return new Promise(resolve => {
    const probe = createNetServer()
    probe.once("error", () => resolve(false))
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)))
  })
}

async function findAvailablePort(startPort) {
  if (!Number.isInteger(startPort) || startPort < 1024 || startPort > 65500) throw new Error("Neplatný STEAMRADAR_DEV_UI_PORT.")
  for (let port = startPort; port < Math.min(startPort + 100, 65536); port++) {
    if (await isPortAvailable(port)) return port
  }
  throw new Error(`Nenašel jsem volný port pro SteamRadar UI od ${startPort}.`)
}

function shutdown(code) {
  if (stopping) return
  stopping = true
  for (const child of children) if (child.exitCode === null) child.kill()
  process.exitCode = code
}
