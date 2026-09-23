/**
 * Trafikverket API Client
 * Handles HTTP communication with the Trafikverket API
 */

import { XMLRequestBuilder, parseRoadNumber } from "./xml-builder.js";
import { XMLResponseParser, TrafikverketAPIError } from "./xml-parser.js";
import type { WeatherStationInfo, CameraInfo, SituationInfo, TrafficFlowInfo, RoadConditionInfo } from "../types/trafikverket.js";

const TRAFIKVERKET_API_URL = "https://api.trafikinfo.trafikverket.se/v2/data.xml";

export interface TrafikverketClientConfig {
  apiKey: string;
  timeout?: number; // milliseconds
}

export class TrafikverketClient {
  private xmlBuilder: XMLRequestBuilder;
  private xmlParser: XMLResponseParser;
  private timeout: number;
  private stationCache: WeatherStationInfo[] | null = null;
  private cacheTimestamp: number | null = null;
  private readonly CACHE_TTL = 3600000; // 1 hour in milliseconds

  constructor(config: TrafikverketClientConfig) {
    if (!config.apiKey) {
      throw new Error("Trafikverket API key is required");
    }

    this.xmlBuilder = new XMLRequestBuilder(config.apiKey);
    this.xmlParser = new XMLResponseParser();
    this.timeout = config.timeout || 10000; // 10 seconds default
  }

  /**
   * Make a raw request to the Trafikverket API
   */
  private async makeRequest(xmlRequest: string): Promise<string> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(TRAFIKVERKET_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
        },
        body: xmlRequest,
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 401) {
          throw new TrafikverketAPIError("Invalid API key (401 Unauthorized)");
        }
        throw new TrafikverketAPIError(
          `HTTP ${response.status}: ${response.statusText}`,
        );
      }

      const xmlResponse = await response.text();
      return xmlResponse;
    } catch (error) {
      if (error instanceof TrafikverketAPIError) {
        throw error;
      }
      if ((error as Error).name === "AbortError") {
        throw new TrafikverketAPIError("Request timeout");
      }
      throw new TrafikverketAPIError(
        `Network error: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Get current weather data for a specific station by name
   */
  async getWeatherStation(stationName: string): Promise<WeatherStationInfo | null> {
    const xmlRequest = this.xmlBuilder.buildWeatherMeasurepointRequest(stationName, 1);
    const xmlResponse = await this.makeRequest(xmlRequest);
    const measurepoints = this.xmlParser.parseWeatherMeasurepoints(xmlResponse);

    if (measurepoints.length === 0) {
      return null;
    }

    return this.xmlParser.transformToWeatherStationInfo(measurepoints[0]);
  }

  /**
   * Fetch all stations from API (with caching)
   */
  private async fetchAllStations(): Promise<WeatherStationInfo[]> {
    const now = Date.now();

    // Return cached data if valid
    if (
      this.stationCache &&
      this.cacheTimestamp &&
      now - this.cacheTimestamp < this.CACHE_TTL
    ) {
      return this.stationCache;
    }

    // Fetch all stations (no filter, high limit to get everything)
    const xmlRequest = this.xmlBuilder.buildListStationsRequest(undefined, 1000);
    const xmlResponse = await this.makeRequest(xmlRequest);
    const measurepoints = this.xmlParser.parseWeatherMeasurepoints(xmlResponse);

    this.stationCache = measurepoints.map((mp) =>
      this.xmlParser.transformToWeatherStationInfo(mp),
    );
    this.cacheTimestamp = now;

    return this.stationCache;
  }

  /**
   * List all weather stations (with client-side filtering for better search)
   */
  async listWeatherStations(
    namePattern?: string,
    limit = 100,
  ): Promise<WeatherStationInfo[]> {
    // Fetch all stations (cached after first call)
    const allStations = await this.fetchAllStations();

    // If no pattern, return first N stations
    if (!namePattern) {
      return allStations.slice(0, limit);
    }

    // Client-side filtering with SQL-style wildcard support
    // Convert SQL wildcards (%) to regex
    const regexPattern = namePattern
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&') // Escape regex special chars
      .replace(/%/g, '.*'); // Replace % with .*

    const regex = new RegExp(`^${regexPattern}$`, 'i'); // Case-insensitive, full match

    const filtered = allStations.filter((station) =>
      regex.test(station.name),
    );

    return filtered.slice(0, limit);
  }

  /**
   * Get weather stations near a geographic location (within radius)
   * Location must be specified as latitude and longitude in WGS84
   */
  async getWeatherStationsNearLocation(
    latitude: number,
    longitude: number,
    radiusKm = 30,
    limit = 50
  ): Promise<Array<WeatherStationInfo & { distance: number }>> {
    // Fetch all weather stations
    const stations = await this.fetchAllStations();

    // Calculate distances and filter by radius
    const withDistances = stations
      .map((station) => {
        const coords = station.location?.wgs84
          ? this.parseWGS84Point(station.location.wgs84)
          : null;

        if (!coords) {
          return null;
        }

        const distance = this.haversineDistance(
          latitude,
          longitude,
          coords.lat,
          coords.lon
        );

        if (distance <= radiusKm) {
          return {
            ...station,
            distance: Math.round(distance * 100) / 100, // Round to 2 decimals
          };
        }

        return null;
      })
      .filter((s): s is typeof stations[0] & { distance: number } => s !== null);

    // Sort by distance ascending
    return withDistances.sort((a, b) => a.distance - b.distance).slice(0, limit);
  }

  /**
   * Get historical weather observations for a measurement point
   */
  async getWeatherObservations(
    measurepointId: number,
    limit = 10,
  ): Promise<WeatherStationInfo[]> {
    const xmlRequest = this.xmlBuilder.buildWeatherObservationRequest(
      measurepointId,
      limit,
    );
    const xmlResponse = await this.makeRequest(xmlRequest);
    const observations = this.xmlParser.parseWeatherObservations(xmlResponse);

    // Transform observations to WeatherStationInfo format
    return observations.map((obs) => ({
      id: obs.Measurepoint?.Id?.toString() || "",
      name: obs.Measurepoint?.Name || "",
      location: {
        wgs84: obs.Measurepoint?.Geometry?.WGS84,
      },
      observation: {
        sampleTime: obs.Sample,
        airTemp: obs.Air?.Temperature?.Value,
        roadTemp: obs.Surface?.Temperature?.Value,
        dewpoint: obs.Air?.Dewpoint?.Value,
        humidity: obs.Air?.RelativeHumidity?.Value,
        wind:
          obs.Wind && obs.Wind.length > 0
            ? {
                speed: obs.Wind[0].Speed?.Value,
                direction: obs.Wind[0].Direction?.Value,
                height: obs.Wind[0].Height,
              }
            : undefined,
        precipitation: {
          type: obs.Weather?.Precipitation,
        },
        roadConditions: {
          ice: obs.Surface?.Ice,
          snow: obs.Surface?.Snow,
          water: obs.Surface?.Water,
        },
      },
      modifiedTime: obs.ModifiedTime,
    }));
  }

  /**
   * Get cameras with photo URLs (optionally filtered by location name or county)
   */
  async getCameras(namePattern?: string, county?: number, limit = 10): Promise<CameraInfo[]> {
    const xmlRequest = this.xmlBuilder.buildCameraRequest(namePattern, county, limit);
    const xmlResponse = await this.makeRequest(xmlRequest);
    const cameras = this.xmlParser.parseCameras(xmlResponse);

    return cameras.map((camera) => this.xmlParser.transformToCameraInfo(camera));
  }

  /**
   * Get traffic situations (accidents, closures, disturbances)
   */
  async getTrafficSituations(
    roadNumber?: string,
    county?: number,
    limit = 50,
  ): Promise<SituationInfo[]> {
    const xmlRequest = this.xmlBuilder.buildSituationRequest(roadNumber, county, limit);
    const xmlResponse = await this.makeRequest(xmlRequest);
    const situations = this.xmlParser.parseSituations(xmlResponse);

    // Flatten all deviations from all situations
    let results = situations.flatMap((s) =>
      this.xmlParser.transformToSituationInfo(s)
    );

    // The API returns whole situations; keep only the deviations on the requested road
    if (roadNumber) {
      const numeric = parseRoadNumber(roadNumber);
      results = results.filter((s) =>
        numeric !== undefined ? s.roadNumberNumeric === numeric : s.roadNumber === roadNumber,
      );
    }

    // limit applies to situations in the API; cap the flattened deviations too
    return results.slice(0, limit);
  }

  /**
   * Get traffic flow data (speeds and vehicle counts)
   */
  async getTrafficFlow(limit = 50): Promise<TrafficFlowInfo[]> {
    const xmlRequest = this.xmlBuilder.buildTrafficFlowRequest(limit);
    const xmlResponse = await this.makeRequest(xmlRequest);
    const flows = this.xmlParser.parseTrafficFlows(xmlResponse);

    return flows.map((f) => this.xmlParser.transformToTrafficFlowInfo(f));
  }

  /**
   * Get road condition data (ice, snow, water on roads)
   */
  async getRoadConditions(roadNumber?: string, limit = 50): Promise<RoadConditionInfo[]> {
    const xmlRequest = this.xmlBuilder.buildRoadConditionRequest(roadNumber, limit);
    const xmlResponse = await this.makeRequest(xmlRequest);
    const conditions = this.xmlParser.parseRoadConditions(xmlResponse);

    return conditions.map((c) => this.xmlParser.transformToRoadConditionInfo(c));
  }

  /**
   * Parse WGS84 POINT string and extract coordinates
   * Format: "POINT (longitude latitude)"
   */
  private parseWGS84Point(wgs84String?: string): { lon: number; lat: number } | null {
    if (!wgs84String) return null;
    const match = wgs84String.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (!match) return null;
    return { lon: parseFloat(match[1]), lat: parseFloat(match[2]) };
  }

  /**
   * Calculate distance between two WGS84 coordinates using Haversine formula
   * Returns distance in kilometers
   */
  private haversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
    const R = 6371; // Earth's radius in km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Get cameras near a geographic location (within radius)
   * Location must be specified as latitude and longitude in WGS84
   */
  async getCamerasNearLocation(
    latitude: number,
    longitude: number,
    radiusKm = 30,
    county?: number,
    limit = 50
  ): Promise<Array<CameraInfo & { distance: number }>> {
    // Fetch all cameras (API has no practical limit for Camera objects)
    // This ensures we can search the entire country for proximity
    const cameras = await this.getCameras(undefined, county, 10000);

    // Calculate distances and filter by radius
    const withDistances = cameras
      .map((camera) => {
        const coords = camera.location?.coordinates
          ? this.parseWGS84Point(camera.location.coordinates)
          : null;

        if (!coords) {
          return null;
        }

        const distance = this.haversineDistance(
          latitude,
          longitude,
          coords.lat,
          coords.lon
        );

        if (distance <= radiusKm) {
          return {
            ...camera,
            distance: Math.round(distance * 100) / 100, // Round to 2 decimals
          };
        }

        return null;
      })
      .filter((c): c is typeof cameras[0] & { distance: number } => c !== null);

    // Sort by distance ascending
    return withDistances.sort((a, b) => a.distance - b.distance).slice(0, limit);
  }

  /**
   * Format weather data as human-readable text
   */
  formatWeatherStation(station: WeatherStationInfo): string {
    const lines: string[] = [];

    lines.push(`Weather Station: ${station.name}`);
    lines.push(`ID: ${station.id}`);
    lines.push("");

    const obs = station.observation;
    if (!obs) {
      lines.push("No current observation data available.");
      return lines.join("\n");
    }

    if (obs.sampleTime) {
      lines.push(`Sample Time: ${obs.sampleTime}`);
      lines.push("");
    }

    // Temperatures
    lines.push("Temperatures:");
    if (obs.airTemp !== undefined) {
      lines.push(`  Air: ${obs.airTemp.toFixed(1)}°C`);
    }
    if (obs.roadTemp !== undefined) {
      lines.push(`  Road: ${obs.roadTemp.toFixed(1)}°C`);
    }
    if (obs.dewpoint !== undefined) {
      lines.push(`  Dew Point: ${obs.dewpoint.toFixed(1)}°C`);
    }
    lines.push("");

    // Atmospheric conditions
    lines.push("Atmospheric Conditions:");
    if (obs.humidity !== undefined) {
      lines.push(`  Humidity: ${obs.humidity.toFixed(0)}%`);
    }
    if (obs.visibility !== undefined) {
      lines.push(`  Visibility: ${obs.visibility.toFixed(0)} m`);
    }
    if (obs.precipitation?.type) {
      lines.push(`  Precipitation Type: ${obs.precipitation.type}`);
    }
    if (obs.precipitation?.amount !== undefined) {
      lines.push(`  Precipitation Amount: ${obs.precipitation.amount.toFixed(1)} mm/h`);
    }
    lines.push("");

    // Wind
    if (obs.wind) {
      lines.push("Wind:");
      if (obs.wind.speed !== undefined) {
        lines.push(`  Speed: ${obs.wind.speed.toFixed(1)} m/s`);
      }
      if (obs.wind.speedMax !== undefined) {
        lines.push(`  Max Speed (Gusts): ${obs.wind.speedMax.toFixed(1)} m/s`);
      }
      if (obs.wind.direction !== undefined) {
        const direction = this.xmlParser.formatWindDirection(obs.wind.direction);
        lines.push(`  Direction: ${direction} (${obs.wind.direction}°)`);
      }
      if (obs.wind.height !== undefined) {
        lines.push(`  Sensor Height: ${obs.wind.height} m`);
      }
      lines.push("");
    }

    // Road conditions
    const road = obs.roadConditions;
    if (road) {
      lines.push("Road Conditions:");
      if (road.ice !== undefined) {
        lines.push(`  Ice: ${road.ice ? "Yes" : "No"}`);
        if (road.ice && road.iceDepth !== undefined) {
          lines.push(`    Depth: ${road.iceDepth.toFixed(1)} mm`);
        }
      }
      if (road.snow !== undefined) {
        lines.push(`  Snow: ${road.snow ? "Yes" : "No"}`);
        if (road.snow && road.snowDepth !== undefined) {
          lines.push(`    Depth: ${road.snowDepth.toFixed(1)} mm`);
        }
      }
      if (road.water !== undefined) {
        lines.push(`  Water: ${road.water ? "Yes" : "No"}`);
        if (road.water && road.waterDepth !== undefined) {
          lines.push(`    Depth: ${road.waterDepth.toFixed(1)} mm`);
        }
      }
    }

    return lines.join("\n");
  }
}
