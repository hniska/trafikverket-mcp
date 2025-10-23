/**
 * MCP Server Implementation for Trafikverket API
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  InitializeRequestSchema,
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
    .optional()
    .default(100)
    .describe("Maximum number of stations to return (default: 100)"),
});

const GetCamerasSchema = z.object({
  namePattern: z
    .string()
    .optional()
    .describe("Optional pattern to filter camera names (SQL LIKE syntax)"),
  county: z
    .number()
    .int()
    .min(1)
    .max(25)
    .optional()
    .describe("Optional Swedish county number (1-25) to filter cameras by region"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(10)
    .describe("Maximum number of cameras to return (default: 10)"),
});

const GetCamerasNearLocationSchema = z.object({
  latitude: z
    .number()
    .min(-90)
    .max(90)
    .describe("Latitude in WGS84 (e.g., 64.75 for Skellefteå)"),
  longitude: z
    .number()
    .min(-180)
    .max(180)
    .describe("Longitude in WGS84 (e.g., 20.95 for Skellefteå)"),
  radiusKm: z
    .number()
    .min(0.1)
    .optional()
    .default(30)
    .describe("Search radius in kilometers (default: 30)"),
  county: z
    .number()
    .int()
    .min(1)
    .max(25)
    .optional()
    .describe("Optional Swedish county number to filter results by region"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(50)
    .describe("Maximum number of cameras to return (default: 50)"),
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
    .optional()
    .default(10)
    .describe("Maximum number of observations to return (default: 10)"),
});

const GetTrafficSituationsSchema = z.object({
  roadNumber: z
    .string()
    .optional()
    .describe("Road number to filter (e.g., 'E4', '45')"),
  county: z
    .number()
    .int()
    .min(0)
    .max(25)
    .optional()
    .describe("County number (1-25) to filter"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(50)
    .describe("Maximum number of situations to return (default: 50)"),
});

const GetTrafficFlowSchema = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(50)
    .describe("Maximum number of traffic flow measurements to return (default: 50)"),
});

const GetRoadConditionsSchema = z.object({
  roadNumber: z
    .string()
    .optional()
    .describe("Road number to filter (e.g., 'E4', '45')"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(50)
    .describe("Maximum number of road conditions to return (default: 50)"),
});

const GetWeatherStationsNearLocationSchema = z.object({
  latitude: z
    .number()
    .min(-90)
    .max(90)
    .describe("Latitude in WGS84 (e.g., 64.75 for Skellefteå)"),
  longitude: z
    .number()
    .min(-180)
    .max(180)
    .describe("Longitude in WGS84 (e.g., 20.95 for Skellefteå)"),
  radiusKm: z
    .number()
    .min(0.1)
    .optional()
    .default(30)
    .describe("Search radius in kilometers (default: 30)"),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .default(50)
    .describe("Maximum number of stations to return (default: 50)"),
});

const GetCameraImageSchema = z.object({
  photoUrl: z
    .string()
    .url()
    .describe("The photo URL from a camera (obtained from get_cameras tool)"),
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
      "Search uses case-insensitive substring matching (e.g., 'Timrå', 'Fjärryta', 'Uppsala', '222', 'Lidingöbron').",
    inputSchema: {
      type: "object",
      properties: {
        namePattern: {
          type: "string",
          description:
            "Optional substring pattern to filter stations (e.g., 'Timrå', 'Fjärryta', 'Uppsala'). Matches any part of the station name, case-insensitive.",
        },
        limit: {
          type: "number",
          description: "Maximum number of stations to return (default: 100)",
          minimum: 1,
        },
      },
    },
  },
  {
    name: "get_weather_stations_near_location",
    description:
      "Find weather measurement stations near a specific geographic location. " +
      "Returns stations within the specified radius, sorted by distance. " +
      "Coordinates must be in WGS84 format (latitude, longitude). " +
      "Example: weather stations near Skellefteå (latitude: 64.75, longitude: 20.95)",
    inputSchema: {
      type: "object",
      properties: {
        latitude: {
          type: "number",
          description: "Latitude in WGS84 decimal degrees (e.g., 64.75 for Skellefteå, valid range: -90 to 90)",
        },
        longitude: {
          type: "number",
          description: "Longitude in WGS84 decimal degrees (e.g., 20.95 for Skellefteå, valid range: -180 to 180)",
        },
        radiusKm: {
          type: "number",
          description: "Search radius in kilometers (default: 30, minimum: 0.1)",
        },
        limit: {
          type: "number",
          description: "Maximum number of stations to return (default: 50)",
          minimum: 1,
        },
      },
      required: ["latitude", "longitude"],
    },
  },
  {
    name: "get_cameras",
    description:
      "Get information about traffic cameras in Sweden with photo URLs. " +
      "Returns camera details including photo URLs, location, direction, county, and GPS coordinates. " +
      "Use the photo URLs to fetch current camera images. " +
      "Can be filtered by camera name pattern or by Swedish county number.",
    inputSchema: {
      type: "object",
      properties: {
        namePattern: {
          type: "string",
          description: "Optional substring pattern to filter camera names (e.g., 'E4', 'Stockholm'). Matches any part of the name, case-insensitive.",
        },
        county: {
          type: "number",
          description: "Optional Swedish county number (1-25). Examples: 1=Stockholm, 14=Västra Götaland, 24=Västerbotten (Skellefteå area), 25=Norrbotten",
        },
        limit: {
          type: "number",
          description: "Maximum number of cameras to return (default: 10)",
          minimum: 1,
        },
      },
    },
  },
  {
    name: "get_cameras_near_location",
    description:
      "Find traffic cameras near a specific geographic location. " +
      "Returns cameras within the specified radius, sorted by distance. " +
      "Coordinates must be in WGS84 format (latitude, longitude). " +
      "Example: cameras near Skellefteå (latitude: 64.75, longitude: 20.95)",
    inputSchema: {
      type: "object",
      properties: {
        latitude: {
          type: "number",
          description: "Latitude in WGS84 decimal degrees (e.g., 64.75 for Skellefteå, valid range: -90 to 90)",
        },
        longitude: {
          type: "number",
          description: "Longitude in WGS84 decimal degrees (e.g., 20.95 for Skellefteå, valid range: -180 to 180)",
        },
        radiusKm: {
          type: "number",
          description: "Search radius in kilometers (default: 30, minimum: 0.1)",
        },
        county: {
          type: "number",
          description: "Optional Swedish county number (1-25) to filter results by region before distance calculation",
        },
        limit: {
          type: "number",
          description: "Maximum number of cameras to return (default: 50)",
          minimum: 1,
        },
      },
      required: ["latitude", "longitude"],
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
          description: "Maximum number of observations to return (default: 10)",
          minimum: 1,
        },
      },
      required: ["measurepointId"],
    },
  },
  {
    name: "get_traffic_situations",
    description:
      "Get current traffic situations including accidents, roadwork, closures, and incidents in Sweden. " +
      "Returns active traffic disturbances with severity levels, locations, and time information. " +
      "Can be filtered by road number or county.",
    inputSchema: {
      type: "object",
      properties: {
        roadNumber: {
          type: "string",
          description: "Optional road number (e.g., 'E4', '45', 'E20')",
        },
        county: {
          type: "number",
          description: "Optional county number (1=Stockholm, 14=Västra Götaland, etc.)",
        },
        limit: {
          type: "number",
          description: "Maximum number of situations to return (default: 50)",
          minimum: 1,
        },
      },
    },
  },
  {
    name: "get_traffic_flow",
    description:
      "Get real-time traffic flow data including vehicle counts and average speeds at measurement points. " +
      "Returns current traffic density and speed information from monitoring sites across Sweden.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of traffic flow measurements to return (default: 50)",
          minimum: 1,
        },
      },
    },
  },
  {
    name: "get_road_conditions",
    description:
      "Get current road condition status including ice, snow, and water on road surfaces. " +
      "Returns location-specific information about road surface conditions and temperatures. " +
      "Can be filtered by road number.",
    inputSchema: {
      type: "object",
      properties: {
        roadNumber: {
          type: "string",
          description: "Optional road number (e.g., 'E4', '45', 'E20') to filter",
        },
        limit: {
          type: "number",
          description: "Maximum number of road conditions to return (default: 50)",
          minimum: 1,
        },
      },
    },
  },
  {
    name: "get_camera_image",
    description:
      "Fetch the actual image from a traffic camera. " +
      "Takes a photo URL (obtained from get_cameras tool) and returns the image as base64-encoded data. " +
      "Use this to retrieve the current traffic camera photo for viewing.",
    inputSchema: {
      type: "object",
      properties: {
        photoUrl: {
          type: "string",
          description: "The photo URL from a camera (get this from get_cameras tool)",
        },
      },
      required: ["photoUrl"],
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

  // Handle initialization requests
  server.setRequestHandler(InitializeRequestSchema, async (request) => {
    const { protocolVersion, capabilities, clientInfo } = request.params;

    // Log initialization for debugging
    console.error(`[info] Client initialized: ${clientInfo.name} v${clientInfo.version}`);
    console.error(`[info] Client capabilities:`, capabilities);
    console.error(`[info] Requested protocol version: ${protocolVersion}`);

    return {
      protocolVersion: "2025-06-18", // Latest MCP protocol version
      capabilities: {
        tools: {}, // We support tools
      },
      serverInfo: {
        name: "trafikverket-mcp",
        version: "0.1.0",
      },
      instructions: "This server provides access to Swedish road weather and traffic data from Trafikverket. Use the available tools to query weather stations, traffic cameras, and road conditions.",
    };
  });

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

        case "get_weather_stations_near_location": {
          const { latitude, longitude, radiusKm, limit } = GetWeatherStationsNearLocationSchema.parse(args);
          const stations = await client.getWeatherStationsNearLocation(latitude, longitude, radiusKm, limit);

          if (stations.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: `No weather stations found within ${radiusKm}km of coordinates (${latitude}, ${longitude})`,
                },
              ],
            };
          }

          const lines = [`Found ${stations.length} weather station(s) within ${radiusKm}km:`, ""];

          for (const s of stations) {
            const distance = (s as any).distance;
            lines.push(`- ${s.name} (${distance.toFixed(1)}km away) (ID: ${s.id})`);
            if (s.location?.wgs84) lines.push(`  Coordinates: ${s.location.wgs84}`);
            lines.push("");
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

        case "get_cameras": {
          const { namePattern, county, limit } = GetCamerasSchema.parse(args);
          const cameras = await client.getCameras(namePattern, county, limit);

          if (cameras.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: namePattern || county
                    ? `No cameras found matching criteria`
                    : "No cameras found",
                },
              ],
            };
          }

          const lines = [`Found ${cameras.length} camera(s):`, ""];

          for (const c of cameras) {
            lines.push(`- ${c.name} (ID: ${c.id})`);
            if (c.location?.text) lines.push(`  Location: ${c.location.text}`);
            if (c.location?.countyNo) lines.push(`  County: ${c.location.countyNo}`);
            if (c.location?.coordinates) lines.push(`  Coordinates: ${c.location.coordinates}`);
            if (c.direction) lines.push(`  Direction: ${c.direction}`);
            if (c.description) lines.push(`  Description: ${c.description}`);
            if (c.status) lines.push(`  Status: ${c.status}`);
            if (c.type) lines.push(`  Type: ${c.type}`);
            if (c.photoUrl) {
              lines.push(`  Photo URL: ${c.photoUrl}`);
              if (c.photoTime) lines.push(`  Photo Time: ${c.photoTime}`);
              if (c.hasFullSizePhoto) lines.push(`  Full Size Photo Available: Yes`);
            }
            lines.push("");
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

        case "get_cameras_near_location": {
          const { latitude, longitude, radiusKm, county, limit } = GetCamerasNearLocationSchema.parse(args);
          const cameras = await client.getCamerasNearLocation(latitude, longitude, radiusKm, county, limit);

          if (cameras.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: `No cameras found within ${radiusKm}km of coordinates (${latitude}, ${longitude})`,
                },
              ],
            };
          }

          const lines = [`Found ${cameras.length} camera(s) within ${radiusKm}km:`, ""];

          for (const cameraWithDistance of cameras) {
            const c = cameraWithDistance as typeof cameraWithDistance & { distance: number };
            lines.push(`- ${c.name} (${c.distance.toFixed(1)}km away) (ID: ${c.id})`);
            if (c.location?.text) lines.push(`  Location: ${c.location.text}`);
            if (c.location?.countyNo) lines.push(`  County: ${c.location.countyNo}`);
            if (c.location?.coordinates) lines.push(`  Coordinates: ${c.location.coordinates}`);
            if (c.direction) lines.push(`  Direction: ${c.direction}`);
            if (c.description) lines.push(`  Description: ${c.description}`);
            if (c.status) lines.push(`  Status: ${c.status}`);
            if (c.type) lines.push(`  Type: ${c.type}`);
            if (c.photoUrl) {
              lines.push(`  Photo URL: ${c.photoUrl}`);
              if (c.photoTime) lines.push(`  Photo Time: ${c.photoTime}`);
              if (c.hasFullSizePhoto) lines.push(`  Full Size Photo Available: Yes`);
            }
            lines.push("");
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

        case "get_traffic_situations": {
          const { roadNumber, county, limit } = GetTrafficSituationsSchema.parse(args);
          const situations = await client.getTrafficSituations(roadNumber, county, limit);

          if (situations.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: "No active traffic situations found",
                },
              ],
            };
          }

          const lines = [`Found ${situations.length} traffic situation(s):`, ""];

          for (const s of situations) {
            const severity = s.severity ? `[Severity ${s.severity}/5]` : "";
            lines.push(`${severity} ${s.header}`);
            if (s.roadNumber) lines.push(`  Road: ${s.roadNumber}`);
            if (s.location) lines.push(`  Location: ${s.location}`);
            if (s.message) lines.push(`  ${s.message}`);
            if (s.startTime) lines.push(`  Start: ${s.startTime}`);
            if (s.endTime) lines.push(`  End: ${s.endTime}`);
            lines.push("");
          }

          return {
            content: [{ type: "text", text: lines.join("\n") }],
          };
        }

        case "get_traffic_flow": {
          const { limit } = GetTrafficFlowSchema.parse(args);
          const flows = await client.getTrafficFlow(limit);

          if (flows.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: "No traffic flow data available",
                },
              ],
            };
          }

          const lines = [`Found ${flows.length} traffic flow measurement(s):`, ""];

          for (const f of flows) {
            lines.push(`Site ID: ${f.siteId || "Unknown"}`);
            if (f.measurementTime) lines.push(`  Time: ${f.measurementTime}`);
            if (f.averageSpeed !== undefined) lines.push(`  Average Speed: ${f.averageSpeed.toFixed(1)} km/h`);
            if (f.vehicleFlowRate !== undefined) lines.push(`  Vehicle Flow: ${f.vehicleFlowRate} vehicles/hour`);
            if (f.vehicleType) lines.push(`  Vehicle Type: ${f.vehicleType}`);
            if (f.lane !== undefined) lines.push(`  Lane: ${f.lane}`);
            if (f.measurementSide) lines.push(`  Measurement Side: ${f.measurementSide}`);
            lines.push("");
          }

          return {
            content: [{ type: "text", text: lines.join("\n") }],
          };
        }

        case "get_road_conditions": {
          const { roadNumber, limit } = GetRoadConditionsSchema.parse(args);
          const conditions = await client.getRoadConditions(roadNumber, limit);

          if (conditions.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: "No road condition data available",
                },
              ],
            };
          }

          const lines = [`Found ${conditions.length} road condition(s):`, ""];

          for (const c of conditions) {
            lines.push(`Road: ${c.roadNumber || "Unknown"}`);
            if (c.location) lines.push(`  Location: ${c.location}`);
            if (c.temperature !== undefined) lines.push(`  Temperature: ${c.temperature.toFixed(1)}°C`);

            const surface = c.surface;
            if (surface) {
              if (surface.ice !== undefined) {
                lines.push(`  Ice: ${surface.ice ? "Yes" : "No"}${surface.iceDepth !== undefined ? ` (${surface.iceDepth.toFixed(1)} mm)` : ""}`);
              }
              if (surface.snow !== undefined) {
                lines.push(`  Snow: ${surface.snow ? "Yes" : "No"}${surface.snowDepth !== undefined ? ` (${surface.snowDepth.toFixed(1)} mm)` : ""}`);
              }
              if (surface.water !== undefined) {
                lines.push(`  Water: ${surface.water ? "Yes" : "No"}${surface.waterDepth !== undefined ? ` (${surface.waterDepth.toFixed(1)} mm)` : ""}`);
              }
            }

            if (c.precipitation) lines.push(`  Precipitation: ${c.precipitation}`);
            if (c.wind?.speed !== undefined) lines.push(`  Wind Speed: ${c.wind.speed.toFixed(1)} m/s`);
            lines.push("");
          }

          return {
            content: [{ type: "text", text: lines.join("\n") }],
          };
        }

        case "get_camera_image": {
          const { photoUrl } = GetCameraImageSchema.parse(args);

          try {
            // Fetch the image from the URL
            const response = await fetch(photoUrl);

            if (!response.ok) {
              return {
                content: [
                  {
                    type: "text",
                    text: `Failed to fetch camera image: HTTP ${response.status} ${response.statusText}`,
                  },
                ],
                isError: true,
              };
            }

            // Get the image as a buffer
            const arrayBuffer = await response.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);

            // Convert to base64
            const base64Image = buffer.toString('base64');

            // Determine MIME type from URL or response headers
            const contentType = response.headers.get('content-type') || 'image/jpeg';

            return {
              content: [
                {
                  type: "image",
                  data: base64Image,
                  mimeType: contentType,
                },
              ],
            };
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            return {
              content: [
                {
                  type: "text",
                  text: `Failed to fetch camera image: ${errorMessage}`,
                },
              ],
              isError: true,
            };
          }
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
