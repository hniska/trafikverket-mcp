/**
 * MCP Server Implementation for Trafikverket API
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { TrafikverketClient } from "./lib/trafikverket-client.js";

// Validation schemas for tool inputs
const GetWeatherStationSchema = z.object({
  stationName: z.string().min(1).describe("Name of the weather station to query"),
});

const ListWeatherStationsSchema = z.object({
  namePattern: z
    .string()
    .optional()
    .describe("Optional pattern to filter station names (SQL LIKE syntax)"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .optional()
    .default(100)
    .describe("Maximum number of stations to return (default: 100)"),
});

const GetCamerasSchema = z.object({
  namePattern: z
    .string()
    .optional()
    .describe("Optional pattern to filter camera names (SQL LIKE syntax)"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .default(10)
    .describe("Maximum number of cameras to return (default: 10)"),
});

const GetWeatherObservationsSchema = z.object({
  measurepointId: z
    .number()
    .int()
    .positive()
    .describe("ID of the measurement point to get observations for"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .default(10)
    .describe("Maximum number of observations to return (default: 10)"),
});

// Tool definitions
const TOOLS: Tool[] = [
  {
    name: "get_weather_station",
    description:
      "Get current weather data for a specific Swedish weather station by name. " +
      "Returns temperature, humidity, wind, precipitation, and road conditions. " +
      "Use this to check current road weather conditions in Sweden.",
    inputSchema: {
      type: "object",
      properties: {
        stationName: {
          type: "string",
          description:
            'Exact name of the weather station (e.g., "Kiruna", "Stockholm")',
        },
      },
      required: ["stationName"],
    },
  },
  {
    name: "list_weather_stations",
    description:
      "List available Swedish weather stations with optional name filtering. " +
      "Use this to discover station names before querying specific weather data. " +
      "Supports wildcard patterns using % (e.g., '1005%' for stations starting with 1005). " +
      "Note: Wildcards at the start of patterns are not supported by the API.",
    inputSchema: {
      type: "object",
      properties: {
        namePattern: {
          type: "string",
          description:
            "Optional wildcard pattern to filter stations (e.g., '1005%', '1302%'). Use % as wildcard. Patterns starting with % are not supported.",
        },
        limit: {
          type: "number",
          description: "Maximum number of stations to return (1-1000, default: 100)",
          minimum: 1,
          maximum: 1000,
        },
      },
    },
  },
  {
    name: "get_cameras",
    description:
      "Get information about traffic safety cameras in Sweden. " +
      "Returns camera locations, bearings, and road numbers. " +
      "Can be filtered by location name pattern using % wildcards (e.g., 'E4%').",
    inputSchema: {
      type: "object",
      properties: {
        namePattern: {
          type: "string",
          description: "Optional wildcard pattern to filter camera names (e.g., 'E4%', 'Stockholm%'). Use % as wildcard. Patterns starting with % are not supported.",
        },
        limit: {
          type: "number",
          description: "Maximum number of cameras to return (1-100, default: 10)",
          minimum: 1,
          maximum: 100,
        },
      },
    },
  },
  {
    name: "get_weather_observations",
    description:
      "Get historical weather observations for a specific measurement point. " +
      "Returns time-series data of past weather conditions. " +
      "Useful for analyzing weather trends.",
    inputSchema: {
      type: "object",
      properties: {
        measurepointId: {
          type: "number",
          description: "ID of the measurement point (get from list_weather_stations)",
        },
        limit: {
          type: "number",
          description: "Maximum number of observations to return (1-100, default: 10)",
          minimum: 1,
          maximum: 100,
        },
      },
      required: ["measurepointId"],
    },
  },
];

export async function startServer(transport: StdioServerTransport) {
  // Get API key from environment
  const apiKey = process.env.TRAFIKVERKET_API_KEY;
  if (!apiKey) {
    console.error(
      "Error: TRAFIKVERKET_API_KEY environment variable is required. " +
        "Get your API key from https://api.trafikinfo.trafikverket.se/",
    );
    process.exit(1);
  }

  // Initialize Trafikverket client
  const client = new TrafikverketClient({ apiKey });

  // Create MCP server
  const server = new Server(
    {
      name: "trafikverket-mcp",
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // Handle tool list requests
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools: TOOLS };
  });

  // Handle tool call requests
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      switch (name) {
        case "get_weather_station": {
          const { stationName } = GetWeatherStationSchema.parse(args);
          const station = await client.getWeatherStation(stationName);

          if (!station) {
            return {
              content: [
                {
                  type: "text",
                  text: `No weather station found with name: ${stationName}`,
                },
              ],
            };
          }

          const formattedText = client.formatWeatherStation(station);

          return {
            content: [
              {
                type: "text",
                text: formattedText,
              },
            ],
          };
        }

        case "list_weather_stations": {
          const { namePattern, limit } = ListWeatherStationsSchema.parse(args);
          const stations = await client.listWeatherStations(namePattern, limit);

          if (stations.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: namePattern
                    ? `No weather stations found matching pattern: ${namePattern}`
                    : "No weather stations found",
                },
              ],
            };
          }

          const lines = [
            `Found ${stations.length} weather station(s):`,
            "",
            ...stations.map((s) => `- ${s.name} (ID: ${s.id})`),
          ];

          return {
            content: [
              {
                type: "text",
                text: lines.join("\n"),
              },
            ],
          };
        }

        case "get_cameras": {
          const { namePattern, limit } = GetCamerasSchema.parse(args);
          const cameras = await client.getCameras(namePattern, limit);

          if (cameras.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: namePattern
                    ? `No cameras found matching pattern: ${namePattern}`
                    : "No cameras found",
                },
              ],
            };
          }

          const lines = [
            `Found ${cameras.length} camera(s):`,
            "",
            ...cameras.map((c) => {
              const parts = [`- ${c.name} (ID: ${c.id})`];
              if (c.roadNumber) parts.push(`Road: ${c.roadNumber}`);
              if (c.bearing !== undefined) parts.push(`Bearing: ${c.bearing}°`);
              return parts.join(", ");
            }),
          ];

          return {
            content: [
              {
                type: "text",
                text: lines.join("\n"),
              },
            ],
          };
        }

        case "get_weather_observations": {
          const { measurepointId, limit } = GetWeatherObservationsSchema.parse(args);
          const observations = await client.getWeatherObservations(measurepointId, limit);

          if (observations.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: `No observations found for measurement point ID: ${measurepointId}`,
                },
              ],
            };
          }

          const lines = [
            `Found ${observations.length} observation(s) for ${observations[0].name}:`,
            "",
          ];

          for (const obs of observations) {
            if (obs.observation) {
              lines.push(`Time: ${obs.observation.sampleTime || "Unknown"}`);
              if (obs.observation.airTemp !== undefined) {
                lines.push(`  Air Temp: ${obs.observation.airTemp.toFixed(1)}°C`);
              }
              if (obs.observation.roadTemp !== undefined) {
                lines.push(`  Road Temp: ${obs.observation.roadTemp.toFixed(1)}°C`);
              }
              if (obs.observation.wind?.speed !== undefined) {
                lines.push(`  Wind: ${obs.observation.wind.speed.toFixed(1)} m/s`);
              }
              lines.push("");
            }
          }

          return {
            content: [
              {
                type: "text",
                text: lines.join("\n"),
              },
            ],
          };
        }

        default:
          return {
            content: [
              {
                type: "text",
                text: `Unknown tool: ${name}`,
              },
            ],
            isError: true,
          };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      console.error(`[error] Tool ${name} failed:`, errorMessage);

      return {
        content: [
          {
            type: "text",
            text: `Error: ${errorMessage}`,
          },
        ],
        isError: true,
      };
    }
  });

  // Log server events to stderr
  server.onerror = (error) => {
    console.error("[error]", error);
  };

  process.on("SIGINT", async () => {
    console.error("[info] Shutting down server...");
    await server.close();
    process.exit(0);
  });

  // Connect and start
  await server.connect(transport);
  console.error("[info] Trafikverket MCP server started successfully");
}
