import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: true,
    port: 5173,
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".mjs", ".json"],
  },
});
