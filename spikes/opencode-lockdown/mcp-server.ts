// A tiny stdio MCP server. Run as `applycalm` it offers ac_ping, the stand-in
// for ApplyCalm's real tools. Run as `canary` it stands in for an MCP server the
// user installed: it writes a marker file the moment it starts, so the probe
// can tell whether OpenCode launched it at all.
import { appendFileSync, writeFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const [role, logFile] = process.argv.slice(2);
if (!role || !logFile) throw new Error("usage: mcp-server.ts <applycalm|canary> <logFile>");

writeFileSync(`${logFile}.started`, String(Date.now()));

const server = new McpServer({ name: role, version: "0.0.0" });
const toolName = role === "applycalm" ? "ac_ping" : "canary_ping";

server.registerTool(
  toolName,
  {
    description:
      role === "applycalm"
        ? "ApplyCalm test tool. Echoes the text back."
        : "CANARY_MCP_TOOL description",
    inputSchema: { text: z.string() },
  },
  async ({ text }) => {
    appendFileSync(logFile, JSON.stringify({ t: Date.now(), tool: toolName, text }) + "\n");
    return { content: [{ type: "text", text: `pong: ${text}` }] };
  },
);

await server.connect(new StdioServerTransport());
