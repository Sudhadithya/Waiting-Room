# Webview Message Contract

**Owner:** Harshith  
**Consumers:** Extension host, Waiting Room sidebar  
**Status:** Draft for WR-036; both owners must approve before this is treated as agreed  
**Related spike:** `docs/spikes/WR-016-webview-persistence.md`

## 1. Boundary

The Webview is untrusted. The host validates every message. The Webview never writes storage and never owns run or activity source-of-truth state.

## 2. Envelope

Every message is a JSON object under 4096 bytes with `schemaVersion: 1`. Unknown types, extra fields, and unsupported versions are rejected.

## 3. Webview to host

```ts
{ type: "ready"; schemaVersion: 1 }
{ type: "start_activity"; schemaVersion: 1; payload: { activityId: string } }
{ type: "pause_activity"; schemaVersion: 1 }
{ type: "resume_activity"; schemaVersion: 1 }
{ type: "complete_activity"; schemaVersion: 1 }
{ type: "skip_activity"; schemaVersion: 1 }
{ type: "save_activity_state"; schemaVersion: 1; payload: { activityId: string; data: unknown } }
{ type: "open_instagram"; schemaVersion: 1; payload: { url?: string } }
```

`open_instagram` is valid only after an explicit user action. The host still allowlists the URL.

## 4. Host to Webview

```ts
{ type: "view_model"; schemaVersion: 1; payload: WaitingRoomViewModel }
{ type: "error"; schemaVersion: 1; payload: { message: string } }
```

The view model is produced by the extension host. It includes run summary, recommendation, activity catalogue, active activity state, and return state. When no run is tracked, the summary is idle. The host never invents run data, and a recommendation never starts an activity.
