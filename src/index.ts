#!/usr/bin/env node

/**
 * Entry point for Trafikverket MCP Server
 * This server runs locally via STDIO transport
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startServer } from "./server.js";

// Create STDIO transport
const transport = new StdioServerTransport();

// Start the server
startServer(transport).catch((err) => {
  console.error("[fatal] MCP server crashed:", err);
  process.exit(1);
});
