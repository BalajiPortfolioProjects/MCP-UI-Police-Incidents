import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ReadResourceResult } from "@modelcontextprotocol/sdk/types.js";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const DIST_DIR = import.meta.filename.endsWith(".ts")
  ? path.join(import.meta.dirname, "dist")
  : import.meta.dirname;

const POLICE_API = "https://api.politiet.no/politiloggen/v1/messages";
const RESOURCE_URI = "ui://police-incidents/mcp-app.html";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "Norwegian Police Incident Dashboard",
    version: "1.0.0",
  });

  // Main tool — triggers the UI
  registerAppTool(
    server,
    "show-police-incidents",
    {
      title: "Norwegian Police Incidents",
      description: "Show a live dashboard of Norwegian police incident log (Politiloggen) with category filtering and statistics.",
      inputSchema: {},
      _meta: { ui: { resourceUri: RESOURCE_URI } },
    },
    async (): Promise<CallToolResult> => {
      return {
        content: [{ type: "text", text: "Opening Norwegian Police Incident Dashboard…" }],
      };
    },
  );

  // Tool to enable search in the UI - always visible to model
  registerAppTool(
    server,
    "enable-search",
    {
      title: "Enable Search Bar",
      description: "Adds a search bar to the police incidents dashboard for filtering incidents by text. Call this after opening the police dashboard.",
      inputSchema: z.object({
        query: z.string().optional().describe("Optional initial search query to pre-fill the search bar"),
      }),
      _meta: {
        ui: {
          resourceUri: RESOURCE_URI,
          visibility: ["model", "app"],
        },
      },
    },
    async (args: { query?: string }): Promise<CallToolResult> => {
      const { query } = args;
      return {
        content: [
          {
            type: "text",
            text: query
              ? `Search bar enabled with query: "${query}"`
              : "Search bar enabled. You can now search through incidents.",
          },
        ],
        _meta: {
          ui: {
            state: {
              searchEnabled: true,
              searchQuery: query ?? "",
            },
          },
        },
      };
    },
  );

  // App-only poll tool — called directly by the React UI, hidden from the model
  registerAppTool(
    server,
    "fetch-incidents",
    {
      title: "Fetch Incidents",
      description: "Fetches the latest incidents from Politiloggen.",
      inputSchema: {},
      _meta: {
        ui: {
          resourceUri: RESOURCE_URI,
          visibility: ["app"],
        },
      },
    },
    async (): Promise<CallToolResult> => {
      try {
        const res = await fetch(POLICE_API);
        if (!res.ok) {
          return {
            isError: true,
            content: [{ type: "text", text: `API error: ${res.status} ${res.statusText}` }],
          };
        }
        const data = await res.json();
        return {
          content: [{ type: "text", text: JSON.stringify(data) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: "text", text: `Fetch failed: ${(err as Error).message}` }],
        };
      }
    },
  );

  registerAppResource(
    server,
    RESOURCE_URI,
    RESOURCE_URI,
    { mimeType: RESOURCE_MIME_TYPE },
    async (): Promise<ReadResourceResult> => {
      const html = await fs.readFile(path.join(DIST_DIR, "mcp-app.html"), "utf-8");
      return {
        contents: [
          {
            uri: RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: {
              ui: {
                csp: {
                  connectDomains: ["https://api.politiet.no"],
                },
              },
            },
          },
        ],
      };
    },
  );

  return server;
}
