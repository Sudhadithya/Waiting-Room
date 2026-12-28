# WR-015 — Instagram Simple Browser spike

**Owner:** Harshith  
**Status:** Complete, with documented limitations  
**Related decisions:** D-008, D-016, S-001, S-002, S-003

## Goal

Prove whether Waiting Room can open Instagram in an editor browser tab, without using `vscode.env.openExternal` as if it were an editor tab.

The current launcher rejects URLs with embedded credentials. Diagnostics omit URLs and raw host errors. The historical examples below omit URL lines.

## Spike commands

- `Waiting Room Spike: Probe Browser Commands`
- `Waiting Room Spike: Open Instagram` — opens `https://www.instagram.com/` immediately
- `Waiting Room Spike: Open Instagram URL` — asks for a URL only when the user explicitly chooses this command

The launcher lives in `src/integrations/vscode/instagram-browser-launcher.ts`. It tries, in order:

1. `simpleBrowser.api.open` with `{ preserveFocus: true, viewColumn: Beside }`
2. `simpleBrowser.show`
3. `workbench.action.openBrowserEditor` with `{ url, preserveFocus: true }`
4. `workbench.action.browser.open` with `{ url, openToSide: true }`

It never falls back to `vscode.env.openExternal`.

## Host inventory on this machine

| Host | Present | Version |
| --- | --- | --- |
| Cursor | Yes | 3.33.23, VS Code API 1.147.0 |
| VS Code stable | No | Not installed in the default Windows locations |
| VS Code Insiders | Yes | 1.150.0-insider |

Retest date: 26 December 2026. Both Extension Development Hosts were reloaded onto the current spike build before the live checks below.

## S-001 — Can an extension invoke an editor browser?

### VS Code Insiders 1.150.0-insider

Live probe:

```text
probe host=Visual Studio Code - Insiders 1.150.0-insider
simpleBrowser.api.open: no
simpleBrowser.show: no
workbench.action.openBrowserEditor: no
workbench.action.browser.open: yes
```

`Waiting Room Spike: Open Instagram` succeeded with:

```text
method=workbench.action.browser.open
ok=true
```

An editor tab opened to the side, with an address bar showing `https://www.instagram.com/`.

The old Simple Browser command IDs are not a stable assumption on current VS Code Insiders. The integrated browser command is available and can be invoked by the extension.

### Cursor 3.33.23

Cursor ships `extensions/simple-browser` as a compatibility shim. Its README says the upstream webview implementation was removed, and that `simpleBrowser.show`, `simpleBrowser.api.open`, and the localhost external-uri opener redirect to `workbench.action.openBrowserEditor`.

Live probe:

```text
probe host=Cursor 1.147.0
simpleBrowser.api.open: no
simpleBrowser.show: no
workbench.action.openBrowserEditor: yes
workbench.action.browser.open: no
```

`Waiting Room Spike: Open Instagram` succeeded with:

```text
method=workbench.action.openBrowserEditor
ok=true
```

A Cursor editor tab titled **Instagram** opened, with an address bar showing `https://www.instagram.com`.

Cursor and VS Code Insiders currently expose different integrated-browser command IDs. The launcher has to probe and try both.

## S-002 — Does Instagram load in the editor browser?

### VS Code Insiders

First live run:

- `https://www.instagram.com/` loaded in the editor tab.
- The page rendered **Log into Instagram**, with username and password fields.
- Instagram/Meta then triggered a Windows passkey prompt for `accounts.meta.com`.
- No credentials were entered by the spike.

Retest after the user signed in themselves:

- Reloading the Extension Development Host restored the Instagram tab.
- The logged-in feed rendered, including stories and a post.
- `Waiting Room Spike: Open Instagram URL` with `https://www.instagram.com/reels/` opened a second editor tab.
- The Reels page rendered and played, with like, comment, and share controls visible.
- Launch log: `method=workbench.action.browser.open`, `ok=true`.

### Cursor 3.33.23

- `https://www.instagram.com/` loaded in a Cursor editor browser tab.
- The page rendered **Log into Instagram**, with username and password fields.
- No Windows passkey prompt appeared during this Cursor run.
- No credentials were entered.
- Cursor and VS Code Insiders do not share the Instagram session. The Insiders login did not carry over.
- `Waiting Room Spike: Open Instagram URL` with `https://www.instagram.com/reels/` opened another editor tab.
- Instagram then redirected that logged-out session to `https://www.instagram.com/accounts/login/?next=...`.
- Launch log: `method=workbench.action.openBrowserEditor`, `ok=true`.

Reel URL navigation works. A logged-out editor browser still has to pass Instagram's login gate before Reels play.

## S-003 — Cursor behaviour

The same user-invoked spike commands work in Cursor. The working command ID is `workbench.action.openBrowserEditor`, not `workbench.action.browser.open`. Instagram home and the login page load. A logged-out Reel URL redirects to Instagram login. Cursor's browser tab also shows back/forward, reload, and an address bar.

## Focus

The spike command is user-invoked. After launch, the Instagram editor tab became the active tab on both hosts. D-016 still forbids automatically opening Instagram later.

- `simpleBrowser.api.open` and `workbench.action.openBrowserEditor` are invoked with `preserveFocus: true`.
- `workbench.action.browser.open` accepts `{ url, openToSide, reuseUrlFilter }` and has no `preserveFocus` argument. The spike opens it to the side.
- Cursor's `openBrowserEditor` path opened in the current editor group. It did not create a side-by-side group.

## Exact invocation used by the spike

Insiders:

```ts
await vscode.commands.executeCommand("workbench.action.browser.open", {
  url: "https://www.instagram.com/",
  openToSide: true,
});
```

Cursor:

```ts
await vscode.commands.executeCommand("workbench.action.openBrowserEditor", {
  url: "https://www.instagram.com/",
  preserveFocus: true,
});
```

## Known limitations

- VS Code stable is not installed; Insiders was used as the VS Code host.
- Simple Browser command IDs were absent in both tested hosts.
- Cursor and Insiders currently need different integrated-browser command IDs.
- Opening Instagram can show the login page, and Insiders previously raised a Windows passkey dialog. Waiting Room cannot suppress Windows Hello, bypass login, or enter credentials.
- Cursor and Insiders keep separate Instagram sessions.
- A logged-out Reel URL redirects to Instagram login.
- Each launch currently opens a new editor browser tab rather than reusing an existing Instagram tab.
- The integrated browser tab is browser-like by design: back/forward, reload, and an address bar. D-008 requires an editor browser tab, not a seamless in-sidebar Instagram view. VS Code currently has no extension API to hide that address bar.
- If a later host cannot show Instagram, D-008 stays unchanged until both owners review a fallback.

## Optional follow-up

The user can sign in to Instagram in the Cursor editor browser themselves. Do not automate credentials.
