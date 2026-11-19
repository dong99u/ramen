import { defineConfig } from "vite";
import { attachRoom } from "./room.js";

export default defineConfig({
  build: {
    rolldownOptions: {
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
  plugins: [
    {
      name: "ramen-room",
      configureServer(server) {
        if (server.httpServer) attachRoom(server.httpServer);
      },
      configurePreviewServer(server) {
        attachRoom(server.httpServer);
      },
    },
  ],
});
