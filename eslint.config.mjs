import { isBuiltin } from "node:module";
import path from "node:path";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";

const entryPoint = path.resolve(import.meta.dirname, "src/extension");
const hostModules =
  /^(?:vscode|react|react-dom)(?:\/|$)|^node:|(?:^|\/)(?:adapters|integrations|ui)(?:\/|$)/;

const portableCore = {
  create(context) {
    function check({ source }) {
      if (!source) return; // Local export without a module specifier.
      const name =
        source.type === "TemplateLiteral" && !source.expressions.length
          ? source.quasis[0].value.cooked
          : source.value;
      if (typeof name !== "string") {
        context.report({
          node: source,
          message:
            "Use a literal import path so core dependencies can be checked.",
        });
        return;
      }

      const target = path
        .resolve(path.dirname(context.filename), name)
        .replace(/\.[jt]s$/, "");
      if (
        isBuiltin(name) ||
        hostModules.test(name) ||
        path.relative(entryPoint, target) === ""
      ) {
        context.report({
          node: source,
          message:
            "D-022 requires core to be independent of the host, adapters and UI.",
        });
      }
    }

    return {
      ImportDeclaration: check,
      ImportExpression: check,
      TSImportType: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
    };
  },
};

export default defineConfig(
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "out/**",
      ".github/modernize/.runtime/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ["src/core/**/*.ts"],
    plugins: { "waiting-room": { rules: { "portable-core": portableCore } } },
    rules: { "waiting-room/portable-core": "error" },
  },
);
