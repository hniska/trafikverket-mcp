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

  describe("getCameras", () => {
    let client: TrafikverketClient;

    beforeEach(() => {
      client = new TrafikverketClient({ apiKey: "test-key" });
    });

    it("should fetch cameras without filters", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>TestCam1</Name>
              <CountyNo>24</CountyNo>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCameras(undefined, undefined, 10);
      expect(cameras).toHaveLength(1);
      expect(cameras[0].name).toBe("TestCam1");
      expect(cameras[0].location?.countyNo).toBe(24);
      expect(cameras[0].location?.coordinates).toBe("POINT (20.95 64.75)");
    });

    it("should filter cameras by county", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>VasterbottenCam</Name>
              <CountyNo>24</CountyNo>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCameras(undefined, 24, 10);
      expect(cameras).toHaveLength(1);
      expect(cameras[0].location?.countyNo).toBe(24);

      // Verify the request includes CountyNo filter
      const callArgs = (global.fetch as any).mock.calls[0];
      const requestBody = callArgs[1].body;
      expect(requestBody).toContain('CountyNo');
      expect(requestBody).toContain('value="24"');
    });

    it("should filter cameras by name pattern", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>E4 Stockholm</Name>
              <CountyNo>1</CountyNo>
              <Geometry>
                <WGS84>POINT (18.07 59.33)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCameras("E4", undefined, 10);
      expect(cameras).toHaveLength(1);
      expect(cameras[0].name).toContain("E4");
    });

    it("should include geographic fields in API request", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT></RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      await client.getCameras(undefined, undefined, 10);

      const callArgs = (global.fetch as any).mock.calls[0];
      const requestBody = callArgs[1].body;
      expect(requestBody).toContain("Geometry.WGS84");
      expect(requestBody).toContain("CountyNo");
    });

    it("should handle cameras with missing coordinates gracefully", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>NoCoordsCamera</Name>
              <CountyNo>1</CountyNo>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCameras(undefined, undefined, 10);
      expect(cameras).toHaveLength(1);
      expect(cameras[0].location?.coordinates).toBeUndefined();
      expect(cameras[0].location?.countyNo).toBe(1);
    });

    it("should handle CountyNo as array format from API", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>TestCam</Name>
              <CountyNo>24</CountyNo>
              <CountyNo>25</CountyNo>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCameras(undefined, undefined, 10);
      expect(cameras[0].location?.countyNo).toBe(24); // Should take first value
    });
  });

  describe("getCamerasNearLocation - Proximity Search", () => {
    let client: TrafikverketClient;

    beforeEach(() => {
      client = new TrafikverketClient({ apiKey: "test-key" });
    });

    it("should find cameras within radius", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>CloseCamera</Name>
              <CountyNo>24</CountyNo>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
            <Camera>
              <Id>2</Id>
              <Name>FarCamera</Name>
              <CountyNo>24</CountyNo>
              <Geometry>
                <WGS84>POINT (25.0 70.0)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      // Search near Skellefteå (64.75, 20.95) with 50km radius
      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 50);

      // Should only find the close camera
      expect(cameras.length).toBeGreaterThan(0);
      expect(cameras[0].name).toBe("CloseCamera");
      expect((cameras[0] as any).distance).toBeLessThan(1); // Almost at exact same location
    });

    it("should sort results by distance", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>Camera30km</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.52)</WGS84>
              </Geometry>
            </Camera>
            <Camera>
              <Id>2</Id>
              <Name>Camera10km</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.84)</WGS84>
              </Geometry>
            </Camera>
            <Camera>
              <Id>3</Id>
              <Name>Camera20km</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.68)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 100);

      // Verify sorted by distance (closest first)
      expect(cameras.length).toBe(3);
      const distances = cameras.map((c: any) => c.distance);
      expect(distances).toEqual([...distances].sort((a, b) => a - b));
    });

    it("should respect radius limit", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>Close</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
            <Camera>
              <Id>2</Id>
              <Name>Far</Name>
              <Geometry>
                <WGS84>POINT (22.0 66.0)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 50); // 50km radius

      // FarCamera should be filtered out (too far)
      expect(cameras.every((c: any) => c.distance <= 50)).toBe(true);
    });

    it("should return empty array if no cameras within radius", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>VeryFarCamera</Name>
              <Geometry>
                <WGS84>POINT (0.0 0.0)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 100);
      expect(cameras).toHaveLength(0);
    });

    it("should fetch all cameras (no limit) for comprehensive search", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>TestCam</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      await client.getCamerasNearLocation(64.75, 20.95, 100);

      // Verify that 10000 (all cameras) were requested
      const callArgs = (global.fetch as any).mock.calls[0];
      const requestBody = callArgs[1].body;
      expect(requestBody).toContain('limit="10000"');
    });

    it("should respect result limit parameter", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            ${Array.from({ length: 100 }, (_, i) => `
            <Camera>
              <Id>${i}</Id>
              <Name>Camera${i}</Name>
              <Geometry>
                <WGS84>POINT (20.95 ${64.75 + (i * 0.01)})</WGS84>
              </Geometry>
            </Camera>
            `).join('')}
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 200, undefined, 10);

      // Should return at most 10 cameras
      expect(cameras.length).toBeLessThanOrEqual(10);
    });

    it("should handle missing coordinates in proximity search", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>NoCoordsCamera</Name>
            </Camera>
            <Camera>
              <Id>2</Id>
              <Name>WithCoordsCamera</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 50);

      // Should only include camera with coordinates
      expect(cameras.length).toBe(1);
      expect(cameras[0].name).toBe("WithCoordsCamera");
    });

    it("should calculate accurate distances using Haversine formula", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>TestCamera</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 100);

      // Should have approximately 0 distance (same location)
      expect(cameras.length).toBe(1);
      expect((cameras[0] as any).distance).toBeLessThan(1);
    });

    it("should filter by county when provided for proximity search", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>VasterbottenCam</Name>
              <CountyNo>24</CountyNo>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 100, 24);

      expect(cameras.length).toBe(1);

      // Verify county filter was applied in API request
      const callArgs = (global.fetch as any).mock.calls[0];
      const requestBody = callArgs[1].body;
      expect(requestBody).toContain('CountyNo');
      expect(requestBody).toContain('value="24"');
    });

    it("should work without county filter - coordinates only", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>NorthernCam</Name>
              <CountyNo>24</CountyNo>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
            <Camera>
              <Id>2</Id>
              <Name>SouthernCam</Name>
              <CountyNo>1</CountyNo>
              <Geometry>
                <WGS84>POINT (18.07 59.33)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      // Search without county parameter - should search across entire country
      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 1000);

      expect(cameras.length).toBeGreaterThan(0);
      // Should include camera from different county (county 24 near Skellefteå)
      expect(cameras[0].location?.countyNo).toBe(24);

      // Verify API request does NOT include county filter
      const callArgs = (global.fetch as any).mock.calls[0];
      const requestBody = callArgs[1].body;
      // Should not have a filter with CountyNo value
      expect(requestBody).not.toContain('value="24"');
      expect(requestBody).not.toContain('value="1"');
    });

    it("county parameter is optional - should default to undefined", async () => {
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Camera>
              <Id>1</Id>
              <Name>TestCam</Name>
              <Geometry>
                <WGS84>POINT (20.95 64.75)</WGS84>
              </Geometry>
            </Camera>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      // Call without county parameter
      const cameras = await client.getCamerasNearLocation(64.75, 20.95, 100);

      expect(cameras).toBeDefined();
      expect(cameras.length).toBeGreaterThan(0);
    });
  });

  describe("getWeatherStationsNearLocation - Proximity Search", () => {
    let client: TrafikverketClient;

    beforeEach(() => {
      client = new TrafikverketClient({ apiKey: "test-key" });
    });

    it("should find weather stations within radius", async () => {
      const mockStations: WeatherStationInfo[] = [
        {
          id: "1",
          name: "CloseStation",
          location: { wgs84: "POINT (20.95 64.75)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
        {
          id: "2",
          name: "FarStation",
          location: { wgs84: "POINT (25.0 70.0)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
      ];

      // Mock fetchAllStations
      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 50);

      // Should only find the close station
      expect(stations.length).toBeGreaterThan(0);
      expect(stations[0].name).toBe("CloseStation");
      expect((stations[0] as any).distance).toBeLessThan(1);
    });

    it("should sort results by distance", async () => {
      const mockStations: WeatherStationInfo[] = [
        {
          id: "1",
          name: "Station30km",
          location: { wgs84: "POINT (20.95 64.52)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
        {
          id: "2",
          name: "Station10km",
          location: { wgs84: "POINT (20.95 64.84)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
        {
          id: "3",
          name: "Station20km",
          location: { wgs84: "POINT (20.95 64.68)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
      ];

      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 100);

      expect(stations.length).toBe(3);
      const distances = stations.map((s: any) => s.distance);
      expect(distances).toEqual([...distances].sort((a, b) => a - b));
    });

    it("should respect radius limit", async () => {
      const mockStations: WeatherStationInfo[] = [
        {
          id: "1",
          name: "Close",
          location: { wgs84: "POINT (20.95 64.75)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
        {
          id: "2",
          name: "Far",
          location: { wgs84: "POINT (22.0 66.0)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
      ];

      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 50);

      // All should be within 50km
      expect(stations.every((s: any) => s.distance <= 50)).toBe(true);
    });

    it("should return empty array if no stations within radius", async () => {
      const mockStations: WeatherStationInfo[] = [
        {
          id: "1",
          name: "VeryFarStation",
          location: { wgs84: "POINT (0.0 0.0)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
      ];

      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 100);

      expect(stations).toHaveLength(0);
    });

    it("should handle missing coordinates gracefully", async () => {
      const mockStations: WeatherStationInfo[] = [
        {
          id: "1",
          name: "NoCoordsStation",
          location: {},
          modifiedTime: "2024-01-01T00:00:00Z",
        },
        {
          id: "2",
          name: "WithCoordsStation",
          location: { wgs84: "POINT (20.95 64.75)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
      ];

      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 50);

      // Should only include station with coordinates
      expect(stations.length).toBe(1);
      expect(stations[0].name).toBe("WithCoordsStation");
    });

    it("should respect result limit parameter", async () => {
      const mockStations: WeatherStationInfo[] = Array.from({ length: 100 }, (_, i) => ({
        id: i.toString(),
        name: `Station${i}`,
        location: { wgs84: `POINT (20.95 ${64.75 + (i * 0.01)})` },
        modifiedTime: "2024-01-01T00:00:00Z",
      }));

      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 200, 10);

      // Should return at most 10 stations
      expect(stations.length).toBeLessThanOrEqual(10);
    });

    it("should calculate accurate distances using Haversine formula", async () => {
      const mockStations: WeatherStationInfo[] = [
        {
          id: "1",
          name: "TestStation",
          location: { wgs84: "POINT (20.95 64.75)" },
          modifiedTime: "2024-01-01T00:00:00Z",
        },
      ];

      vi.spyOn(client, "fetchAllStations" as any).mockResolvedValueOnce(mockStations);

      const stations = await client.getWeatherStationsNearLocation(64.75, 20.95, 100);

      // Should have approximately 0 distance (same location)
      expect(stations.length).toBe(1);
      expect((stations[0] as any).distance).toBeLessThan(1);
    });
  });

  describe("getTrafficSituations", () => {
    it("should match road number 'E4' against API format 'E 4' and drop other roads' deviations", async () => {
      const client = new TrafikverketClient({ apiKey: "test-key" });
      const mockXmlResponse = `<?xml version="1.0" encoding="UTF-8"?>
        <RESPONSE>
          <RESULT>
            <Situation>
              <Id>sit-1</Id>
              <Deviation>
                <Header>Vägarbete</Header>
                <RoadNumber>E 4</RoadNumber>
                <RoadNumberNumeric>4</RoadNumberNumeric>
              </Deviation>
              <Deviation>
                <Header>Annan väg</Header>
                <RoadNumber>Väg 45</RoadNumber>
                <RoadNumberNumeric>45</RoadNumberNumeric>
              </Deviation>
            </Situation>
          </RESULT>
        </RESPONSE>`;

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => mockXmlResponse,
      });

      const situations = await client.getTrafficSituations("E4");

      expect(situations).toHaveLength(1);
      expect(situations[0].header).toBe("Vägarbete");
    });
  });

  describe("getTrafficSituations - limit", () => {
    it("should cap flattened deviations at the requested limit", async () => {
      const client = new TrafikverketClient({ apiKey: "test-key" });
      const dev = "<Deviation><Header>X</Header></Deviation>";
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => `<RESPONSE><RESULT><Situation><Id>a</Id>${dev}${dev}${dev}</Situation></RESULT></RESPONSE>`,
      });

      const situations = await client.getTrafficSituations(undefined, undefined, 2);

      expect(situations).toHaveLength(2);
    });
  });
});
