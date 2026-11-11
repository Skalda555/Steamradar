import { httpRouter } from "convex/server"
import { auth } from "./auth"
import * as steam from "./steam_auth"

const http = httpRouter()

auth.addHttpRoutes(http)

http.route({ path: "/steam/login", method: "GET", handler: steam.login })
http.route({ path: "/steam/callback", method: "GET", handler: steam.callback })
http.route({ path: "/steam/me", method: "GET", handler: steam.me })
http.route({ path: "/steam/wishlist", method: "GET", handler: steam.wishlist })
http.route({ path: "/steam/owned", method: "GET", handler: steam.owned })
http.route({ path: "/steam/me", method: "OPTIONS", handler: steam.options })
http.route({ path: "/steam/wishlist", method: "OPTIONS", handler: steam.options })
http.route({ path: "/steam/owned", method: "OPTIONS", handler: steam.options })

export default http
