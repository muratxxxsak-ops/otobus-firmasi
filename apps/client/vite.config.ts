import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// GitHub Pages altında /otobus-firmasi/ yolunda yayınlanacak.
export default defineConfig({ base: "./", plugins: [svelte()] });
