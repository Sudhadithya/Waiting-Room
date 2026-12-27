# WR-016 — Webview messaging and persistence spike

**Owner:** Harshith  
**Status:** Complete as a spike; shared contract not approved  
**Related contract:** `docs/contracts/ACTIVITY_CONTRACT.md`

## Goal

Show that a Webview can send a typed user intent, that the extension host validates it, and that sample versioned state survives reload.

## Spike command

`Waiting Room Spike: Webview Persistence`

## Draft message shape

This is a spike draft only. It is not an approved shared contract.

Webview to host:

```ts
{ type: "ready"; schemaVersion: 1 }
{ type: "save_note"; schemaVersion: 1; payload: { note: string } }
{ type: "reset"; schemaVersion: 1 }
```

Host to Webview:

```ts
{ type: "state"; restore: { source: "missing" | "stored" | "corrupt"; state: SpikeSampleState } }
{ type: "error"; error: string }
```

Validation rules:

- Message must be a JSON object under 4096 bytes.
- `schemaVersion` must be `1`.
- Unknown types and extra fields are rejected.
- Notes are strings of at most 280 characters.
- The Webview never writes storage. The host writes `workspaceState`.

## Persistence

Key: `waitingRoom.spike.sampleState`

```ts
{
  schemaVersion: 1,
  note: string,
  updatedAt: number
}
```

Missing or corrupt data restores an empty version-1 state instead of throwing.

## Manual checks

1. Run **Waiting Room Spike: Webview Persistence**.
2. Save a note.
3. Close the panel, reopen it, and confirm the note returns.
4. Reload the window, reopen the spike, and confirm the note still returns.
5. Confirm a malformed message is rejected if one is injected from the host tests.

## Live evidence

Host: Cursor 3.33.23 Extension Development Host. Date: 26 December 2026.

1. The spike opened beside the existing Instagram tab with `preserveFocus: true`. Initial restore was `Restored from missing · schema 1 · updatedAt 0`.
2. Saved note: `WR-016 live check: keep this note after reload.` Status became `Restored from stored · schema 1 · updatedAt 1798289840174`.
3. Closed the panel and reopened **Waiting Room Spike: Webview Persistence**. The same note and `updatedAt` returned from stored state.
4. Ran **Developer: Reload Window**, then reopened the spike. The same note and `updatedAt` returned from stored state.
5. Host unit tests reject non-object messages, unknown types, extra fields, unsupported versions, oversize notes, and oversize payloads.

The Webview never wrote storage. The host wrote `workspaceState` key `waitingRoom.spike.sampleState`.

## Limitations

- This is not the Waiting Room sidebar.
- The draft message contract still needs review by both owners before WR-035 / WR-036.
