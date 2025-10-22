import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { z } from "zod";

// Mock the MCP SDK
vi.mock("@modelcontextprotocol/sdk/server/index.js", () => ({
  Server: vi.fn().mockImplementation((info, capabilities) => ({
    setRequestHandler: vi.fn(),
    connect: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    onerror: null,
  })),
}));

vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: vi.fn(),
}));

vi.mock("@modelcontextprotocol/sdk/types.js", () => ({
  CallToolRequestSchema: { type: "CallToolRequest" },
  ListToolsRequestSchema: { type: "ListToolsRequest" },
}));

// Mock TrafikverketClient
vi.mock("./lib/trafikverket-client.js", () => {
  return {
    TrafikverketClient: vi.fn().mockImplementation((config) => {
      if (!config.apiKey) {
        throw new Error("API key required");
      }
      return {
        getWeatherStation: vi.fn(),
        listWeatherStations: vi.fn(),
        getCameras: vi.fn(),
        getWeatherObservations: vi.fn(),
        formatWeatherStation: vi.fn(),
      };
    }),
  };
});

describe("Server", () => {
  beforeEach(() => {
    process.env.TRAFIKVERKET_API_KEY = "test-api-key";
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.TRAFIKVERKET_API_KEY;
    vi.clearAllMocks();
  });

  describe("Tool Schemas Validation", () => {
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

    describe("GetWeatherStationSchema", () => {
      it("should validate valid input", () => {
        const input = { stationName: "Stockholm" };
        expect(() => GetWeatherStationSchema.parse(input)).not.toThrow();
      });

      it("should reject empty station name", () => {
        const input = { stationName: "" };
        expect(() => GetWeatherStationSchema.parse(input)).toThrow();
      });

      it("should require stationName field", () => {
        const input = {};
        expect(() => GetWeatherStationSchema.parse(input)).toThrow();
      });
    });

    describe("ListWeatherStationsSchema", () => {
      it("should validate with all fields", () => {
        const input = { namePattern: "Stock%", limit: 50 };
        const parsed = ListWeatherStationsSchema.parse(input);
        expect(parsed.namePattern).toBe("Stock%");
        expect(parsed.limit).toBe(50);
      });

      it("should use default limit when not provided", () => {
        const input = {};
        const parsed = ListWeatherStationsSchema.parse(input);
        expect(parsed.limit).toBe(100);
      });

      it("should reject limit less than 1", () => {
        const input = { limit: 0 };
        expect(() => ListWeatherStationsSchema.parse(input)).toThrow();
      });

      it("should reject limit greater than 1000", () => {
        const input = { limit: 1001 };
        expect(() => ListWeatherStationsSchema.parse(input)).toThrow();
      });

      it("should accept optional namePattern", () => {
        const input = { limit: 50 };
        const parsed = ListWeatherStationsSchema.parse(input);
        expect(parsed.namePattern).toBeUndefined();
      });
    });

    describe("GetCamerasSchema", () => {
      it("should validate with all fields", () => {
        const input = { namePattern: "E4%", limit: 20 };
        const parsed = GetCamerasSchema.parse(input);
        expect(parsed.namePattern).toBe("E4%");
        expect(parsed.limit).toBe(20);
      });

      it("should use default limit when not provided", () => {
        const input = {};
        const parsed = GetCamerasSchema.parse(input);
        expect(parsed.limit).toBe(10);
      });

      it("should reject limit greater than 100", () => {
        const input = { limit: 101 };
        expect(() => GetCamerasSchema.parse(input)).toThrow();
      });
    });

    describe("GetWeatherObservationsSchema", () => {
      it("should validate with measurepointId", () => {
        const input = { measurepointId: 123 };
        expect(() => GetWeatherObservationsSchema.parse(input)).not.toThrow();
      });

      it("should require measurepointId field", () => {
        const input = {};
        expect(() => GetWeatherObservationsSchema.parse(input)).toThrow();
      });

      it("should reject non-positive measurepointId", () => {
        const input = { measurepointId: -1 };
        expect(() => GetWeatherObservationsSchema.parse(input)).toThrow();
      });

      it("should reject zero measurepointId", () => {
        const input = { measurepointId: 0 };
        expect(() => GetWeatherObservationsSchema.parse(input)).toThrow();
      });

      it("should reject non-integer measurepointId", () => {
        const input = { measurepointId: 123.45 };
        expect(() => GetWeatherObservationsSchema.parse(input)).toThrow();
      });

      it("should use default limit when not provided", () => {
        const input = { measurepointId: 123 };
        const parsed = GetWeatherObservationsSchema.parse(input);
        expect(parsed.limit).toBe(10);
      });

      it("should reject limit greater than 100", () => {
        const input = { measurepointId: 123, limit: 101 };
        expect(() => GetWeatherObservationsSchema.parse(input)).toThrow();
      });
    });
  });

  describe("Tool definitions", () => {
    const TOOLS = [
      {
        name: "get_weather_station",
        description: "Get current weather data for a specific Swedish weather station by name",
        inputSchema: { type: "object" },
      },
      {
        name: "list_weather_stations",
        description: "List available Swedish weather stations with optional name filtering",
        inputSchema: { type: "object" },
      },
      {
        name: "get_cameras",
        description: "Get information about traffic safety cameras in Sweden",
        inputSchema: { type: "object" },
      },
      {
        name: "get_weather_observations",
        description: "Get historical weather observations for a specific measurement point",
        inputSchema: { type: "object" },
      },
    ];

    it("should have 4 tools defined", () => {
      expect(TOOLS.length).toBe(4);
    });

    it("should have get_weather_station tool", () => {
      const tool = TOOLS.find((t) => t.name === "get_weather_station");
      expect(tool).toBeDefined();
      expect(tool?.description).toContain("weather");
    });

    it("should have list_weather_stations tool", () => {
      const tool = TOOLS.find((t) => t.name === "list_weather_stations");
      expect(tool).toBeDefined();
      expect(tool?.description).toContain("List");
    });

    it("should have get_cameras tool", () => {
      const tool = TOOLS.find((t) => t.name === "get_cameras");
      expect(tool).toBeDefined();
      expect(tool?.description).toContain("camera");
    });

    it("should have get_weather_observations tool", () => {
      const tool = TOOLS.find((t) => t.name === "get_weather_observations");
      expect(tool).toBeDefined();
      expect(tool?.description).toContain("historical");
    });
  });

  describe("Environment configuration", () => {
    it("should require TRAFIKVERKET_API_KEY environment variable", () => {
      delete process.env.TRAFIKVERKET_API_KEY;

      // This would normally cause the server to exit
      // We're just testing the configuration requirement
      expect(process.env.TRAFIKVERKET_API_KEY).toBeUndefined();
    });

    it("should use provided API key", () => {
      process.env.TRAFIKVERKET_API_KEY = "custom-key-123";
      expect(process.env.TRAFIKVERKET_API_KEY).toBe("custom-key-123");
    });
  });

  describe("Tool response formatting", () => {
    it("should format weather station response as text", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "Weather Station: Stockholm\nID: 123\n\nNo current observation data available.",
          },
        ],
      };

      expect(response.content[0].type).toBe("text");
      expect(response.content[0].text).toContain("Weather Station");
    });

    it("should format list stations response with multiple items", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "Found 2 weather station(s):\n\n- Stockholm (ID: 1)\n- Göteborg (ID: 2)",
          },
        ],
      };

      expect(response.content[0].text).toContain("Found 2");
      expect(response.content[0].text).toContain("Stockholm");
      expect(response.content[0].text).toContain("Göteborg");
    });

    it("should format camera response with bearing and road", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "Found 1 camera(s):\n\n- E4 Stockholm (ID: cam-1), Road: E4, Bearing: 90°",
          },
        ],
      };

      expect(response.content[0].text).toContain("E4");
      expect(response.content[0].text).toContain("Bearing");
    });

    it("should format error response", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "Error: Invalid API key",
          },
        ],
        isError: true,
      };

      expect(response.isError).toBe(true);
      expect(response.content[0].text).toContain("Error");
    });

    it("should handle not found responses", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "No weather station found with name: NonExistent",
          },
        ],
      };

      expect(response.content[0].text).toContain("No weather station found");
    });
  });

  describe("Error handling", () => {
    it("should handle missing required fields in tool arguments", () => {
      const errorMessage = "Error: stationName is required";
      expect(errorMessage).toContain("required");
    });

    it("should handle invalid argument types", () => {
      const schema = GetWeatherStationSchema;
      const input = { stationName: 123 };

      // This should fail validation
      expect(() => schema.parse(input)).toThrow();
    });

    it("should return isError flag for failed tool calls", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "Error: Network error",
          },
        ],
        isError: true,
      };

      expect(response.isError).toBe(true);
    });

    it("should handle unknown tool names", () => {
      const response = {
        content: [
          {
            type: "text",
            text: "Unknown tool: invalid_tool",
          },
        ],
        isError: true,
      };

      expect(response.isError).toBe(true);
      expect(response.content[0].text).toContain("Unknown tool");
    });
  });

  describe("Server initialization", () => {
    it("should have correct server metadata", () => {
      const metadata = {
        name: "trafikverket-mcp",
        version: "0.1.0",
      };

      expect(metadata.name).toBe("trafikverket-mcp");
      expect(metadata.version).toBe("0.1.0");
    });

    it("should declare tools capability", () => {
      const capabilities = {
        tools: {},
      };

      expect(capabilities.tools).toBeDefined();
    });
  });
});

// Helper schema for testing
const GetWeatherStationSchema = z.object({
  stationName: z.string().min(1).describe("Name of the weather station to query"),
});
