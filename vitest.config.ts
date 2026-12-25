import { defineConfig } from "vitest/config"

// The tests run in a zone that is far from UTC, or a time that leans on the zone of the computer would look right on a server.
process.env.TZ = "America/New_York"

export default defineConfig({ test: {
    // The laws try many charts, and a computer that does much else is slow.
    testTimeout: 30_000, include: ["test/*.test.ts"] } })
