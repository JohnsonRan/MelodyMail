/**
 * Runs a Playwright browser suite, building `web/dist` first unless MELODYMAIL_SKIP_BUILD=1
 * (set by `scripts/release.ts` right after `bun run check` has already built it).
 */
const bun = process.execPath;

function run(args: string[]): number {
  return Bun.spawnSync(args, { stdout: "inherit", stderr: "inherit" }).exitCode;
}

if (process.env.MELODYMAIL_SKIP_BUILD !== "1") {
  const code = run([bun, "--bun", "vite", "build"]);
  if (code !== 0) process.exit(code);
}

process.exit(run([bun, "test", "--timeout", "20000", ...process.argv.slice(2)]));
