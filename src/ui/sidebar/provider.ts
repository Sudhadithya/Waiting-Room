import * as vscode from "vscode";
import type { ActivityManager } from "../../activities/manager";
import {
  INSTAGRAM_HOME_URL,
  isAllowedInstagramUrl,
  launchInstagramInEditorTab,
} from "../../integrations/vscode/instagram-browser-launcher";
import { validateWebviewMessage } from "../webview/messages";
import { renderSidebarHtml } from "./html";
import { createWaitingRoomViewModel, type SidebarSession } from "./view-model";

export const SIDEBAR_VIEW_ID = "waitingRoom.sidebar";

export class WaitingRoomSidebarProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private clock: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly manager: ActivityManager,
    private readonly getSession: () => SidebarSession,
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [],
    };
    webviewView.webview.html = renderSidebarHtml(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((message: unknown) => {
      void this.handleMessage(message);
    });
    webviewView.onDidDispose(() => {
      this.stopClock();
      this.view = undefined;
    });
    void this.postViewModel();
  }

  async refresh(): Promise<void> {
    await this.postViewModel();
  }

  dispose(): void {
    this.stopClock();
    this.view = undefined;
  }

  private async handleMessage(message: unknown): Promise<void> {
    const validation = validateWebviewMessage(message);
    if (!validation.ok) {
      await this.postError(validation.error);
      return;
    }

    try {
      switch (validation.intent.type) {
        case "ready":
          await this.postViewModel();
          return;
        case "start_activity":
          await this.manager.apply(
            "start",
            validation.intent.payload.activityId,
          );
          await this.postViewModel();
          return;
        case "pause_activity":
          await this.manager.apply("pause");
          await this.postViewModel();
          return;
        case "resume_activity":
          await this.manager.apply("resume");
          await this.postViewModel();
          return;
        case "complete_activity":
          await this.manager.apply("complete");
          await this.postViewModel();
          return;
        case "skip_activity":
          await this.manager.apply("skip");
          await this.postViewModel();
          return;
        case "save_activity_state":
          await this.manager.saveData(
            validation.intent.payload.activityId,
            validation.intent.payload.data,
          );
          await this.postViewModel();
          return;
        case "open_instagram":
          if (!this.getSession().sessionEnabled) {
            await this.postError("Waiting Room is disabled for this session.");
            return;
          }
          await this.openInstagram(validation.intent.payload.url);
          return;
      }
    } catch (error) {
      await this.postError(
        error instanceof Error ? error.message : "Activity update failed.",
      );
    }
  }

  private async openInstagram(url = INSTAGRAM_HOME_URL): Promise<void> {
    if (!isAllowedInstagramUrl(url)) {
      await this.postError("Only https://instagram.com URLs can be opened.");
      return;
    }

    const result = await launchInstagramInEditorTab(
      url,
      vscode.commands,
      vscode.Uri,
      vscode.ViewColumn.Beside,
    );
    if (!result.ok) {
      await this.postError(
        result.error ?? "Instagram could not open in an editor tab.",
      );
    }
  }

  private async postViewModel(): Promise<void> {
    this.syncClock();
    await this.view?.webview.postMessage({
      type: "view_model",
      schemaVersion: 1,
      payload: createWaitingRoomViewModel(this.manager, this.getSession()),
    });
  }

  private async postError(message: string): Promise<void> {
    await this.view?.webview.postMessage({
      type: "error",
      schemaVersion: 1,
      payload: { message },
    });
  }

  private syncClock(): void {
    const active = this.getSession().runs.some(
      (run) => run.state === "running" || run.state === "needs_you",
    );
    if (active && this.view && !this.clock) {
      this.clock = setInterval(() => {
        void this.postViewModel();
      }, 1000);
    }
    if (!active) {
      this.stopClock();
    }
  }

  private stopClock(): void {
    if (this.clock) {
      clearInterval(this.clock);
      this.clock = undefined;
    }
  }
}
