import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        accueil: resolve(__dirname, "index.html"),
        bacASable: resolve(__dirname, "bac-a-sable/index.html"),
        console: resolve(__dirname, "admin/index.html"),
      },
    },
  },
});
