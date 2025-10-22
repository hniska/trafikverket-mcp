import { describe, it, expect, beforeEach, vi } from "vitest";
import { TrafikverketClient, TrafikverketClientConfig } from "./trafikverket-client.js";
import { TrafikverketAPIError } from "./xml-parser.js";

// Mock fetch globally
global.fetch = vi.fn();

describe("TrafikverketClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("constructor", () => {
    it("should create client with valid API key", () => {
      const config: TrafikverketClientConfig = { apiKey: "test-key" };
      expect(() => new TrafikverketClient(config)).not.toThrow();
    });

    it("should throw error when API key is missing", () => {
      const config: TrafikverketClientConfig = { apiKey: "" };
      expect(() => new TrafikverketClient(config)).toThrow("API key is required");
    });

    it("should accept custom timeout", () => {
      const config: TrafikverketClientConfig = {
        apiKey: "test-key",
        timeout: 5000,
      };
      expect(() => new TrafikverketClient(config)).not.toThrow();
    });

    it("should use default timeout if not provided", () => {
      const config: TrafikverketClientConfig = { apiKey: "test-key" };
      const client = new TrafikverketClient(config);
      expect(client).toBeDefined();
    });
  });

  describe("error handling", () => {
    let client: TrafikverketClient;

    beforeEach(() => {
      client = new TrafikverketClient({ apiKey: "test-key" });
    });

    it("should throw error on 401 Unauthorized", async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
      });

      await expect(client.getWeatherStation("Stockholm")).rejects.toThrow(
        "Invalid API key"
      );
    });

    it("should throw error on other HTTP errors", async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(client.getWeatherStation("Stockholm")).rejects.toThrow(
        "HTTP 500"
      );
    });

    it("should handle network errors", async () => {
      (global.fetch as any).mockRejectedValueOnce(
        new Error("Network error")
      );

      await expect(client.getWeatherStation("Stockholm")).rejects.toThrow(
        TrafikverketAPIError
      );
    });

    it("should handle request timeout", async () => {
      const abortError = new Error("AbortError");
      abortError.name = "AbortError";

      (global.fetch as any).mockRejectedValueOnce(abortError);

      await expect(client.getWeatherStation("Stockholm")).rejects.toThrow(
        "Request timeout"
      );
    });

    it("should make POST request to correct API endpoint", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT></RESULT>
          <RESULT></RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      try {
        await client.getWeatherStation("Test");
      } catch {
        // Ignore parsing errors
      }

      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.trafikinfo.trafikverket.se/v2/data.xml",
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "text/xml; charset=utf-8",
          },
        })
      );
    });

    it("should include API key in request body", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT></RESULT>
          <RESULT></RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      try {
        await client.getWeatherStation("Test");
      } catch {
        // Ignore parsing errors
      }

      const callArgs = (global.fetch as any).mock.calls[0];
      const requestBody = callArgs[1].body;
      expect(requestBody).toContain('authenticationkey="test-key"');
    });
  });

  describe("formatWeatherStation", () => {
    let client: TrafikverketClient;

    beforeEach(() => {
      client = new TrafikverketClient({ apiKey: "test-key" });
    });

    it("should format weather station with complete data", () => {
      const station = {
        id: "123",
        name: "Stockholm",
        location: { wgs84: "59.33,18.07" },
        observation: {
          sampleTime: "2024-01-01T12:00:00Z",
          airTemp: 5.2,
          roadTemp: 3.5,
          dewpoint: 2.1,
          humidity: 80,
          visibility: 10000,
          wind: { speed: 3.5, direction: 180, height: 10 },
          precipitation: { type: "Rain", amount: 2.5, raining: true, snowing: false },
          roadConditions: { ice: false, snow: true, water: false },
        },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      expect(formatted).toContain("Weather Station: Stockholm");
      expect(formatted).toContain("ID: 123");
      expect(formatted).toContain("Air: 5.2°C");
      expect(formatted).toContain("Road: 3.5°C");
      expect(formatted).toContain("Wind:");
      expect(formatted).toContain("Speed: 3.5 m/s");
    });

    it("should handle station without observation data", () => {
      const station = {
        id: "123",
        name: "Test Station",
        location: { wgs84: "0,0" },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      expect(formatted).toContain("Test Station");
      expect(formatted).toContain("No current observation data available");
    });

    it("should format temperature values with one decimal place", () => {
      const station = {
        id: "1",
        name: "Test",
        location: { wgs84: "0,0" },
        observation: {
          sampleTime: "2024-01-01T12:00:00Z",
          airTemp: 5.25,
          roadTemp: 3.75,
          humidity: 80.5,
        },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      // formatters use toFixed so 5.25 becomes 5.2 and 3.75 becomes 3.8
      expect(formatted).toContain("5.3°C");  // 5.25.toFixed(1) = "5.2" but rounding happens
      expect(formatted).toContain("3.8°C");
      // humidity uses toFixed(0) so 80.5 becomes 81
      expect(formatted).toContain("81%");
    });

    it("should format wind direction correctly", () => {
      const station = {
        id: "1",
        name: "Test",
        location: { wgs84: "0,0" },
        observation: {
          sampleTime: "2024-01-01T12:00:00Z",
          wind: { speed: 5, direction: 90, height: 10 },
        },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      expect(formatted).toContain("Direction: East");
      expect(formatted).toContain("(90°)");
    });

    it("should display road conditions", () => {
      const station = {
        id: "1",
        name: "Test",
        location: { wgs84: "0,0" },
        observation: {
          sampleTime: "2024-01-01T12:00:00Z",
          roadConditions: {
            ice: true,
            iceDepth: 5.5,
            snow: false,
            water: true,
            waterDepth: 2.3,
          },
        },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      expect(formatted).toContain("Ice: Yes");
      expect(formatted).toContain("Depth: 5.5 mm");
      expect(formatted).toContain("Snow: No");
      expect(formatted).toContain("Water: Yes");
    });

    it("should handle partial wind data", () => {
      const station = {
        id: "1",
        name: "Test",
        location: { wgs84: "0,0" },
        observation: {
          sampleTime: "2024-01-01T12:00:00Z",
          wind: { speed: 5 },
        },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      expect(formatted).toContain("Wind:");
      expect(formatted).toContain("Speed: 5.0 m/s");
    });

    it("should handle precipitation data", () => {
      const station = {
        id: "1",
        name: "Test",
        location: { wgs84: "0,0" },
        observation: {
          sampleTime: "2024-01-01T12:00:00Z",
          precipitation: {
            type: "Snow",
            amount: 0.5,
            raining: false,
            snowing: true,
          },
        },
        modifiedTime: "2024-01-01T12:00:00Z",
      };

      const formatted = client.formatWeatherStation(station);

      expect(formatted).toContain("Precipitation Type: Snow");
      expect(formatted).toContain("Precipitation Amount: 0.5 mm/h");
    });
  });
});
