import { defineConfig } from "vitest/config";

// 固定时区：测试一律在 America/Sao_Paulo 下跑（显示时区），存储时区 +08:00 由 timezone 模块定义。
process.env.TZ = "America/Sao_Paulo";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "tests/**/*.test.ts"],
    environment: "node",
    reporters: ["dot"],
  },
});
