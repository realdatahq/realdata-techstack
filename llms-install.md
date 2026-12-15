# Installing the realdata-techstack MCP server (notes for AI agents)

1. Check that Node 18 or later is installed: `node --version`.
2. Ask the user for their Real Data API key. It starts with `rd_`. If they have none, they can buy a lookup pack at https://realdatahq.com/tech-stack-api?source=npm#packs (the key shows right after payment). Do not invent a key.
3. Add this server to the MCP settings file of the client:

```json
{
  "mcpServers": {
    "realdata-techstack": {
      "command": "npx",
      "args": ["-y", "realdata-techstack", "mcp"],
      "env": { "REALDATA_API_KEY": "rd_the_users_key" }
    }
  }
}
```

On Windows, if `npx` cannot be started, use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "realdata-techstack", "mcp"]`.

4. Restart or reload the MCP servers. The server should list 5 tools: `tech_stack_lookup`, `stack_changes`, `companies_using`, `key_balance` and `buy_lookups`.
5. Check the key with `key_balance` (it uses no lookups). Then try `tech_stack_lookup` with `{ "domain": "shopify.com" }` (1 lookup).

Nothing needs to be cloned or built: `npx` downloads the package from npm. The server has no dependencies and writes logs to stderr only.
