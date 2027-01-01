import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmdirSync, lstatSync } from "node:fs";
import { createConnection, createServer, type Socket } from "node:net";
import { join, dirname } from "node:path";
import { parseWaitingEvent, type WaitingEvent } from "../../core";

const pipePrefix = "\\\\.\\pipe\\waiting-room-";
const frameLimit = 4096;
const deadlineMs = 2000;

function localEndpoint(path: string) {
  if (process.platform === "win32")
    return (
      path.startsWith(pipePrefix) &&
      /^[a-f0-9-]{36}$/.test(path.slice(pipePrefix.length))
    );
  if (!/^\/tmp\/wr-[a-zA-Z0-9]{6}\/events$/.test(path)) return false;
  const folder = lstatSync(dirname(path), { throwIfNoEntry: false });
  return (
    folder?.isDirectory() &&
    folder.uid === process.getuid?.() &&
    (folder.mode & 0o077) === 0 &&
    lstatSync(path, { throwIfNoEntry: false })?.isSocket()
  );
}

export type HookDestination = Readonly<{ path: string; token: string }>;

// Only opaque run/event IDs cross the wire. Host routing and vendor session
// metadata stay outside this transport.
function agentEvent(input: unknown) {
  const event = parseWaitingEvent(input);
  if (
    !event ||
    event.source === "task" ||
    event.source === "terminal" ||
    event.cwd !== undefined ||
    event.key !== undefined ||
    event.workspaceId !== undefined ||
    event.sourceSessionId !== undefined ||
    Math.abs(Date.now() - event.occurredAt) > 60000
  )
    return;
  return event;
}

export async function openHookBridge(receive: (event: WaitingEvent) => void) {
  const directory =
    process.platform === "win32" ? undefined : mkdtempSync("/tmp/wr-");
  const path = directory
    ? join(directory, "events")
    : pipePrefix + randomUUID();
  const destination = { path, token: randomUUID() };
  const connections = new Set<Socket>();
  const server = createServer((socket) => {
    connections.add(socket);
    const deadline = setTimeout(() => socket.destroy(), deadlineMs);
    socket.once("close", () => {
      clearTimeout(deadline);
      connections.delete(socket);
    });
    socket.on("error", () => socket.destroy());
    const line = Buffer.alloc(frameLimit);
    let size = 0;
    socket.on("data", (bytes) => {
      if (size + bytes.length > line.length) return socket.destroy();
      bytes.copy(line, size);
      size += bytes.length;
      if (!bytes.includes(10)) return;
      socket.pause();
      if (line.indexOf(10) !== size - 1) return socket.destroy();
      try {
        const message = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            line.subarray(0, size),
          ),
        );
        if (
          message.token !== destination.token ||
          Object.keys(message).length !== 2
        )
          return socket.end("0");
        const event = agentEvent(message.event);
        if (!event) return socket.end("0");
        receive(event);
        socket.end("1");
      } catch {
        socket.end("0");
      }
    });
  });
  server.maxConnections = 16;
  function dispose() {
    server.close();
    for (const socket of connections) socket.destroy();
  }
  if (directory)
    server.once("close", () => {
      try {
        rmdirSync(directory);
      } catch {
        /* Never remove unrelated files. */
      }
    });
  try {
    server.listen(path);
    await once(server, "listening");
  } catch (error) {
    dispose();
    throw error;
  }
  server.on("error", dispose);
  return { destination, dispose };
}

export async function sendHookEvent(
  destination: HookDestination,
  event: WaitingEvent,
) {
  try {
    const checked = agentEvent(event);
    if (
      !checked ||
      !localEndpoint(destination.path) ||
      !/^[a-f0-9-]{36}$/.test(destination.token)
    )
      return false;
    const line =
      JSON.stringify({ token: destination.token, event: checked }) + "\n";
    if (Buffer.byteLength(line) > frameLimit) return false;
    return await new Promise<boolean>((resolve) => {
      const socket = createConnection(destination.path, () =>
        socket.write(line),
      );
      const deadline = setTimeout(() => socket.destroy(), deadlineMs);
      socket.on("error", () => resolve(false));
      socket.once("data", (data) => {
        resolve(data.toString() === "1");
        socket.destroy();
      });
      socket.once("close", () => {
        clearTimeout(deadline);
        resolve(false);
      });
    });
  } catch {
    return false;
  }
}
