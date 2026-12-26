import { ESLint } from "eslint";
import { expect, it } from "vitest";

const eslint = new ESLint();

async function lintCore(code: string) {
  const [result] = await eslint.lintText(code, {
    filePath: "src/core/runs/example.ts",
  });
  return result.messages.map((message) => message.ruleId);
}

it.each([
  'import "vscode";',
  'export const load = () => import("vscode");',
  'export type Task = import("vscode").Task;',
  "export const load = () => import(`vscode`);",
  "export const load = (name: string) => import(name);",
  'export { activate } from "../../extension";',
  'export * from "../../extension.js";',
  'import type { View } from "../../ui/view"; export type { View };',
  'export * from "../../integrations/tasks";',
  'export const load = () => import("react/jsx-runtime");',
  'import "node:fs";',
  'import "fs/promises";',
])("rejects host dependencies in core: %s", async (code) => {
  expect(await lintCore(code)).toEqual(["waiting-room/portable-core"]);
});

it("allows portable imports and re-exports within core", async () => {
  expect(
    await lintCore(`
      export * from "../events";
      export const load = () => import("./state");
      import "./extension";
    `),
  ).toEqual([]);
});
