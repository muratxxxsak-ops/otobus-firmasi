import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { writeFileSync, mkdirSync } from "node:fs";

// Her derlemenin kendi sürüm kimliği olur. Telefon açılışta sunucudaki sürümü önbelleksiz sorar,
// farklıysa sayfayı yeniler; böylece iPhone eski sürümde takılı kalmaz.
const SURUM = (process.env.GITHUB_SHA ?? "yerel").slice(0, 7) + "-" + Date.now().toString(36);

export default defineConfig({
  base: "./",
  define: { __SURUM__: JSON.stringify(SURUM) },
  plugins: [
    svelte(),
    {
      name: "surum-dosyasi",
      writeBundle(o) {
        const dir = o.dir ?? "dist";
        mkdirSync(dir, { recursive: true });
        writeFileSync(`${dir}/surum.json`, JSON.stringify({ surum: SURUM }));
      },
    },
  ],
});
