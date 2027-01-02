import { observe } from "./integrations/agents/stdin";
import { forwardClaudeHook } from "./integrations/agents/claude/adapter";
observe(process.env.WAITING_ROOM_BRIDGE, forwardClaudeHook);
