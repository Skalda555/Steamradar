import { createApiServer } from "./api.mjs"

const port = Number(process.env.PORT ?? 3001)
const host = process.env.HOST ?? "0.0.0.0"
if (process.env.STEAMRADAR_DEV_MODE === "1") {
  process.env.STEAMRADAR_PUBLIC_URL ||= "http://localhost:5173"
  process.env.STEAMRADAR_PUBLIC_API_URL ||= `http://127.0.0.1:${port}`
}
const server = createApiServer()

server.listen(port, host, () => {
  console.info(JSON.stringify({ event: "api_listening", host, port }))
})

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.info(JSON.stringify({ event: "api_shutdown", signal }))
    server.close(() => process.exit(0))
  })
}
