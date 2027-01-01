import { randomBytes } from "node:crypto";
import type { Webview } from "vscode";

export function renderSidebarHtml(webview: Webview): string {
  const nonce = randomBytes(16).toString("base64");
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"
    />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Waiting Room</title>
    <style>
      body {
        font-family: var(--vscode-font-family);
        color: var(--vscode-foreground);
        background: var(--vscode-sideBar-background);
        padding: 12px;
      }
      h1, h2 { margin: 0 0 8px; font-size: 13px; }
      p, li { margin: 0 0 8px; }
      section { margin-bottom: 16px; }
      .card {
        border: 1px solid var(--vscode-widget-border, transparent);
        padding: 8px;
        margin-bottom: 8px;
      }
      button { margin: 0 6px 6px 0; }
      textarea {
        width: 100%;
        min-height: 72px;
        color: var(--vscode-input-foreground);
        background: var(--vscode-input-background);
        border: 1px solid var(--vscode-input-border, transparent);
      }
      .muted { color: var(--vscode-descriptionForeground); }
      .error { color: var(--vscode-errorForeground); }
      .disclaimer { font-weight: 600; }
    </style>
  </head>
  <body>
    <h1>Waiting Room</h1>
    <p id="restore" class="muted">Waiting for host state…</p>
    <p id="error" class="error" hidden></p>
    <section>
      <h2>Run</h2>
      <p id="run"></p>
    </section>
    <section>
      <h2>Recommendation</h2>
      <p id="recommendation"></p>
    </section>
    <section>
      <h2>Activities</h2>
      <div id="activities"></div>
    </section>
    <section id="active-section" hidden>
      <h2>Current activity</h2>
      <p id="active-title"></p>
      <div id="active-body"></div>
      <button id="pause" type="button">Pause</button>
      <button id="resume" type="button">Resume</button>
      <button id="complete" type="button">Complete</button>
      <button id="skip" type="button">Skip</button>
    </section>
    <section>
      <h2>Return</h2>
      <p id="return"></p>
    </section>
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      const restore = document.getElementById("restore");
      const error = document.getElementById("error");
      const run = document.getElementById("run");
      const recommendation = document.getElementById("recommendation");
      const activities = document.getElementById("activities");
      const activeSection = document.getElementById("active-section");
      const activeTitle = document.getElementById("active-title");
      const activeBody = document.getElementById("active-body");
      const returnState = document.getElementById("return");

      function showError(message) {
        error.hidden = !message;
        error.textContent = message || "";
      }

      function send(message) {
        vscode.postMessage(message);
      }

      function render(model) {
        restore.textContent = "Restored from " + model.restoreSource;
        run.textContent = model.runSummary.detail;
        recommendation.textContent = model.recommendation.detail;
        returnState.textContent = model.returnState.detail;
        activities.replaceChildren();
        for (const activity of model.activities) {
          const card = document.createElement("div");
          card.className = "card";
          const title = document.createElement("p");
          title.textContent = activity.title + " · " + activity.state.status;
          const description = document.createElement("p");
          description.className = "muted";
          description.textContent = activity.description;
          const start = document.createElement("button");
          start.type = "button";
          start.textContent = "Start";
          start.addEventListener("click", () => {
            send({
              type: "start_activity",
              schemaVersion: 1,
              payload: { activityId: activity.id },
            });
          });
          card.append(title, description, start);
          if (activity.id === "instagram") {
            const disclaimer = document.createElement("p");
            disclaimer.className = "disclaimer";
            disclaimer.textContent = model.instagramDisclaimer;
            const open = document.createElement("button");
            open.type = "button";
            open.textContent = "Open Instagram";
            open.addEventListener("click", () => {
              send({ type: "open_instagram", schemaVersion: 1, payload: {} });
            });
            card.append(disclaimer, open);
          }
          activities.append(card);
        }

        const active = model.activeActivity;
        activeSection.hidden = !active;
        activeBody.replaceChildren();
        if (!active) {
          return;
        }
        const descriptor = model.activities.find((item) => item.id === active.activityId);
        activeTitle.textContent = (descriptor ? descriptor.title : active.activityId) + " · " + active.status;
        document.getElementById("pause").hidden = active.status !== "active";
        document.getElementById("resume").hidden = active.status !== "paused";
        if (active.activityId === "intent-note") {
          const note = document.createElement("textarea");
          note.maxLength = 280;
          note.value = active.data && active.data.note ? active.data.note : "";
          const save = document.createElement("button");
          save.type = "button";
          save.textContent = "Save note";
          save.addEventListener("click", () => {
            send({
              type: "save_activity_state",
              schemaVersion: 1,
              payload: { activityId: "intent-note", data: { note: note.value } },
            });
          });
          activeBody.append(note, save);
        }
        if (active.activityId === "instagram") {
          const disclaimer = document.createElement("p");
          disclaimer.className = "disclaimer";
          disclaimer.textContent = model.instagramDisclaimer;
          activeBody.append(disclaimer);
        }
      }

      window.addEventListener("message", (event) => {
        const message = event.data;
        if (message && message.type === "view_model") {
          showError("");
          render(message.payload);
        }
        if (message && message.type === "error") {
          showError(message.payload.message);
        }
      });

      document.getElementById("pause").addEventListener("click", () => {
        send({ type: "pause_activity", schemaVersion: 1 });
      });
      document.getElementById("resume").addEventListener("click", () => {
        send({ type: "resume_activity", schemaVersion: 1 });
      });
      document.getElementById("complete").addEventListener("click", () => {
        send({ type: "complete_activity", schemaVersion: 1 });
      });
      document.getElementById("skip").addEventListener("click", () => {
        send({ type: "skip_activity", schemaVersion: 1 });
      });

      send({ type: "ready", schemaVersion: 1 });
    </script>
  </body>
</html>`;
}
