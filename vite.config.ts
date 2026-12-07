import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// 打包成单个 dist/index.html，双击即可离线游玩（无需服务器）
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 4000,
  },
  server: { port: 5173, strictPort: false },
});
