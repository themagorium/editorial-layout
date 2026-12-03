import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import viteImagemin from "vite-plugin-imagemin";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    viteImagemin({
      // Leave email images exactly as they are: they are opened by Gmail and
      // other mail apps, which mishandle the re-encoded WebP (green, blocky).
      filter: (file: string) => /\.(jpg|jpeg|png|gif|svg)$/i.test(file) && !/[\\/]email[\\/]/.test(file),
      mozjpeg: { quality: 65 },
      pngquant: { quality: [0.6, 0.75] },
      webp: { quality: 65 },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
