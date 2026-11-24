import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { requireTvAds } from "./scripts/check-tv-ads.mjs";
import { startSeoulWeather } from "./seoul-weather.js";
import tvAds from "./shared/tv-ads.json" with { type: "json" };

const root = fileURLToPath(new URL(".", import.meta.url));
const contract = JSON.parse(readFileSync(root + "shared/contract.json", "utf8"));

function requireRealAssets() {
  return {
    name: "ramen-require-real-assets",
    apply: "build",
    buildStart() {
      requireTvAds(root + "public", tvAds);
      const missing = Object.values(contract.models).filter(
        (path) => !existsSync(root + "public" + path),
      );
      if (missing.length)
        this.error(
          "The build needs these model files (npm run assets):\n  " +
            missing.map((path) => "public" + path).join("\n  "),
        );
    },
  };
}

function room() {
  const attach = async (server) => {
    if (!server.httpServer) return;
    const { answerCarts, answerFestival, attachRoom } = await import("./room.js");
    const rooms = attachRoom(server.httpServer, { observeWeather: startSeoulWeather });
    server.middlewares.use("/carts", (request, response) => answerCarts(rooms, response));
    server.middlewares.use((request, response, next) => {
      const path = request.url?.split("?")[0];
      if (path !== "/festival" && !path?.startsWith("/festival/")) return next();
      answerFestival(rooms, request, response, { path, adminToken: process.env.ADMIN_TOKEN || null });
    });
  };
  return {
    name: "ramen-room",
    configureServer(server) {
      return attach(server);
    },
    configurePreviewServer(server) {
      return attach(server);
    },
  };
}

export default defineConfig({
  resolve: {
    alias: { "@shared": root + "shared" },
  },
  define: {
    __MODEL_FILES__: JSON.stringify(
      existsSync(root + "public/models")
        ? readdirSync(root + "public/models").filter((file) => file.endsWith(".glb"))
        : [],
    ),
    __MODEL_BYTES__: JSON.stringify(
      existsSync(root + "public/models")
        ? Object.fromEntries(
            readdirSync(root + "public/models")
              .filter((file) => file.endsWith(".glb"))
              .map((file) => [file, statSync(root + "public/models/" + file).size]),
          )
        : {},
    ),
    __AUDIO_FILES__: JSON.stringify(
      existsSync(root + "public/audio")
        ? readdirSync(root + "public/audio").filter((file) => /\.(mp3|ogg|m4a|wav)$/.test(file))
        : [],
    ),
    __AD_FILES__: JSON.stringify(tvAds),
  },
  server: { fs: { allow: [root] } },
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      input: { index: root + "index.html" },
      output: {
        codeSplitting: {
          groups: [
            { name: "three-core", test: /three\.core\.js$/ },
            { name: "three-renderer", test: /three\.module\.js$/ },
          ],
        },
      },
    },
  },
  plugins: [requireRealAssets(), room()],
});
