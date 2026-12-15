# Runs the stdio MCP server (used by MCP directories such as Glama to build and inspect it).
# Pass the key at run time: docker run -i -e REALDATA_API_KEY=rd_your_key <image>
FROM node:26-alpine
WORKDIR /app
COPY package.json index.js index.d.ts mcp.js ./
COPY bin ./bin
ENTRYPOINT ["node", "bin/realdata-techstack.js", "mcp"]
