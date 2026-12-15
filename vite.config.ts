import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { createAppListener } from "./server/app-listener.ts";

export default defineConfig({
  plugins: [react(), {
    name: "ramo-api",
    configureServer(server) {
      const { listener } = createAppListener();
      server.middlewares.use((request, response, next) => {
        if (request.url?.startsWith("/api/")) {
          listener(request, response);
          return;
        }
        next();
      });
    },
  }],
  server: { port: 5180 },
});
