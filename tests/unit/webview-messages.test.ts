import { describe, expect, it } from "vitest";
import { validateWebviewMessage } from "../../src/ui/webview/messages";

describe("validateWebviewMessage", () => {
  it("accepts typed sidebar intents", () => {
    expect(
      validateWebviewMessage({ type: "ready", schemaVersion: 1 }),
    ).toMatchObject({ ok: true });
    expect(
      validateWebviewMessage({
        type: "start_activity",
        schemaVersion: 1,
        payload: { activityId: "intent-note" },
      }),
    ).toMatchObject({ ok: true });
    expect(
      validateWebviewMessage({
        type: "save_activity_state",
        schemaVersion: 1,
        payload: { activityId: "intent-note", data: { note: "Resume here." } },
      }),
    ).toMatchObject({ ok: true });
  });

  it("rejects unknown types, extra fields, and invalid activity data", () => {
    expect(
      validateWebviewMessage({ type: "explode", schemaVersion: 1 }),
    ).toMatchObject({ ok: false });
    expect(
      validateWebviewMessage({
        type: "ready",
        schemaVersion: 1,
        extra: true,
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateWebviewMessage({
        type: "start_activity",
        schemaVersion: 1,
        payload: { activityId: "not-an-activity" },
      }),
    ).toMatchObject({ ok: false });
    expect(validateWebviewMessage("ready")).toMatchObject({ ok: false });
  });
});
