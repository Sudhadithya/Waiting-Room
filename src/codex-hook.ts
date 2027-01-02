import { observe } from "./integrations/agents/stdin";
import { forwardCodexHook } from "./integrations/agents/codex/adapter";
observe(process.env.WAITING_ROOM_CODEX_BRIDGE, forwardCodexHook);
