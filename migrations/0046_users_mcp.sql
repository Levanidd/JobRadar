-- A person's own AI (Claude, ChatGPT, …) reaches their pipeline through /mcp
-- only when the master has ticked MCP for them in Settings → Users.
ALTER TABLE users ADD COLUMN mcp INTEGER NOT NULL DEFAULT 0;
