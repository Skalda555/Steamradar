import { spawn } from "node:child_process"
import { createServer, request as proxyRequest } from "node:http"

const apiPort = Number(process.env.STEAMRADAR_INTERNAL_API_PORT ?? 3001)
const webPort = Number(process.env.STEAMRADAR_INTERNAL_WEB_PORT ?? 3002)
const gatewayPort = Number(process.env.STEAMRADAR_GATEWAY_PORT ?? process.env.PORT ?? 3000)
const api = startWorker("api", "./server/container-api.mjs", {
  HOST: "127.0.0.1", PORT: String(apiPort),
})
const web = startWorker("web", "./.output/server/index.mjs", {
  HOST: "127.0.0.1", PORT: String(webPort), NITRO_HOST: "127.0.0.1", NITRO_PORT: String(webPort),
})

let stopping = false
const gateway = createServer((request, response) => {
  const pathname = new URL(request.url ?? "/", "http://localhost").pathname
  const port = pathname === "/health" || pathname.startsWith("/api/") || pathname.startsWith("/steam/") ? apiPort : webPort
  const upstream = proxyRequest({ hostname: "127.0.0.1", port, method: request.method, path: request.url,
    headers: { ...request.headers, host: `127.0.0.1:${port}` } }, (upstreamResponse) => {
    const headers = { ...upstreamResponse.headers }
    delete headers.connection
    delete headers["keep-alive"]
    delete headers["proxy-authenticate"]
    delete headers["proxy-authorization"]
    delete headers["te"]
    delete headers.trailer
    delete headers["transfer-encoding"]
    delete headers.upgrade
    response.writeHead(upstreamResponse.statusCode ?? 502, headers)
    upstreamResponse.pipe(response)
  })
  upstream.on("error", () => {
    if (!response.headersSent) {
      response.writeHead(502, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" })
      response.end("SteamRadar služba se spouští nebo není dostupná.")
    } else response.destroy()
  })
  request.on("aborted", () => upstream.destroy())
  request.pipe(upstream)
})

for (const [name, worker] of [["api", api], ["web", web]]) {
  worker.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(JSON.stringify({ event: "worker_exit", worker: name, code, signal }))
      shutdown(code && code !== 0 ? code : 1)
    }
  })
  worker.on("error", (error) => {
    console.error(JSON.stringify({ event: "worker_error", worker: name, message: error.message }))
    shutdown(1)
  })
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => shutdown(0))

try {
  await Promise.all([
    waitFor(`http://127.0.0.1:${apiPort}/health`, api),
    waitFor(`http://127.0.0.1:${webPort}/`, web),
  ])
  if (!stopping) {
    gateway.listen(gatewayPort, "0.0.0.0", () => {
      console.info(JSON.stringify({ event: "steamradar_listening", host: "0.0.0.0", port: gatewayPort }))
    })
  }
} catch (error) {
  console.error(JSON.stringify({ event: "startup_failed", message: error.message }))
  shutdown(1)
}

function startWorker(name, entry, env) {
  console.info(JSON.stringify({ event: "worker_start", worker: name }))
  const workerEnv = { ...process.env, ...env }
  if (name === "web") {
    for (const key of ["STEAMRADAR_IMPORT_TOKEN", "STEAMRADAR_IMPORT_TOKEN_FILE", "STEAM_AUTH_SIGNING_SECRET",
      "STEAM_AUTH_SIGNING_SECRET_FILE", "GGDEALS_API_KEY", "GGDEALS_API_KEY_FILE", "STEAM_WEB_API_KEY", "STEAM_WEB_API_KEY_FILE"]) {
      delete workerEnv[key]
    }
  }
  return spawn(process.execPath, [entry], { env: workerEnv, stdio: "inherit" })
}

async function waitFor(url, worker) {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    if (worker.exitCode !== null) throw new Error("Worker skončil před spuštěním služby.")
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) })
      if (response.ok) return
    } catch { /* Retry while the local worker starts. */ }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error("Časový limit při spouštění UI nebo API.")
}

function shutdown(code) {
  if (stopping) return
  stopping = true
  gateway.close()
  api.kill("SIGTERM")
  web.kill("SIGTERM")
  const forceTimer = setTimeout(() => {
    api.kill("SIGKILL")
    web.kill("SIGKILL")
    process.exit(code)
  }, 10_000)
  forceTimer.unref()
  Promise.all([waitExit(api), waitExit(web)]).then(() => {
    clearTimeout(forceTimer)
    process.exit(code)
  })
}

function waitExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  return new Promise(resolve => child.once("exit", resolve))
}
