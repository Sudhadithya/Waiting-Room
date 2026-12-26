import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  { ignores: ["dist/**", "coverage/**", "out/**"] },
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex:
                "^(?:vscode|react|react-dom)(?:/|$)|^node:|(?:^|/)(?:adapters|integrations|ui)(?:/|$)",
              message:
                "D-022 requires core to be independent of the host, adapters and UI.",
            },
          ],
        },
      ],
    },
  },
);
