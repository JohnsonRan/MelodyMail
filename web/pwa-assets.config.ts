import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Icons for the manifest and the page head, generated from public/logo.svg with
// `bun run icons` and committed. The padding colour matches the logo's cobalt tile
// (--color-accent in the melody light theme).
const background = "#2456d4";

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.12, resizeOptions: { background } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background } },
  },
  images: ["public/logo.svg"],
});
