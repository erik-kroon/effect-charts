import { existsSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import * as playwright from "playwright-core"

/** The Chromium in CHROME, else the newest one that Playwright has downloaded on this Mac. */
const executablePath = () => {
  if (process.env.CHROME) return process.env.CHROME
  const root = `${homedir()}/Library/Caches/ms-playwright`
  const found = existsSync(root) ? readdirSync(root).filter((name) => name.startsWith("chromium_headless_shell-")).sort().at(-1) : undefined
  return found && `${root}/${found}/chrome-headless-shell-mac-arm64/chrome-headless-shell`
}

/** BROWSER=webkit or firefox takes the one that Playwright has installed. SINGLE_PROCESS=1 is for a sandbox that does not let Chromium start its other processes. */
export const launch = () =>
  process.env.BROWSER && process.env.BROWSER !== "chromium" ? playwright[process.env.BROWSER].launch() :
  playwright.chromium.launch({
    ...(executablePath() && { executablePath: executablePath() }),
    args: process.env.SINGLE_PROCESS ? ["--single-process", "--no-sandbox"] : []
  })
