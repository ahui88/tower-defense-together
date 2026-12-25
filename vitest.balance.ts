import { defineConfig } from "vitest/config";
// `npm run balance`: scripted players play whole matches and print how far they get.
export default defineConfig({ test: { include: ["src/bots/balance.report.ts"], testTimeout: 600_000, disableConsoleIntercept: true, silent: false } });
