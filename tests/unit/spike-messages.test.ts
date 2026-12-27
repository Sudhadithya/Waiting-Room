import { describe, expect, it } from "vitest";
import { validateSpikeWebviewMessage } from "../../src/ui/webview/spike-messages";

describe("validateSpikeWebviewMessage", () => {
  it("accepts typed intents", () => {
    expect(
      validateSpikeWebviewMessage({ type: "ready", schemaVersion: 1 }),
    ).toEqual({
      ok: true,
      intent: { type: "ready", schemaVersion: 1 },
    });
    expect(
      validateSpikeWebviewMessage({
        type: "save_note",
        schemaVersion: 1,
        payload: { note: "Check the failing test." },
      }),
    ).toMatchObject({ ok: true });
  });

  it("rejects unknown types, versions, extra fields, and oversized notes", () => {
    expect(
      validateSpikeWebviewMessage({ type: "explode", schemaVersion: 1 }),
    ).toMatchObject({ ok: false });
    expect(
      validateSpikeWebviewMessage({ type: "ready", schemaVersion: 2 }),
    ).toMatchObject({ ok: false });
    expect(
      validateSpikeWebviewMessage({
        type: "ready",
        schemaVersion: 1,
        extra: true,
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateSpikeWebviewMessage({
        type: "save_note",
        schemaVersion: 1,
        payload: { note: "x".repeat(281) },
      }),
    ).toMatchObject({ ok: false });
    expect(validateSpikeWebviewMessage("ready")).toMatchObject({ ok: false });
    expect(
      validateSpikeWebviewMessage({
        type: "save_note",
        schemaVersion: 1,
        payload: { note: "x".repeat(5000) },
      }),
    ).toMatchObject({ ok: false });
  });
});
