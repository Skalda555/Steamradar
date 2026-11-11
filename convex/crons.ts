import { cronJobs } from "convex/server"
// No scheduled Steam scans, metadata enrichment or price-history jobs.
// The app retrieves current public Steam data only on explicit user requests.
const crons = cronJobs()

export default crons
