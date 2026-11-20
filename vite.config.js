import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const contract = JSON.parse(readFileSync(root + "shared/contract.json", "utf8"));

/** A build fails when a model from contract.models is missing. There are no stand-ins. */
function requireRealAssets() {
  return {
    name: "ramen-require-real-assets",
    apply: "build",
    buildStart() {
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
    if (!server) return;
    const { attachRoom } = await import("./room.js");
    attachRoom(server);
  };
  return {
    name: "ramen-room",
    configureServer(server) {
      return attach(server.httpServer);
    },
    configurePreviewServer(server) {
      return attach(server.httpServer);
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
    __AUDIO_FILES__: JSON.stringify(
      existsSync(root + "public/audio")
        ? readdirSync(root + "public/audio").filter((file) => /\.(mp3|ogg|m4a|wav)$/.test(file))
        : [],
    ),
    __AD_FILES__: JSON.stringify(
      existsSync(root + "public/ads")
        ? readdirSync(root + "public/ads")
            .filter((file) => /\.(webp|png|jpe?g|avif)$/i.test(file))
            .sort()
        : [],
    ),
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
