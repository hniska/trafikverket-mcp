/**
 * XML Response Parser for Trafikverket API
 * Parses XML responses and transforms them to TypeScript types
 */

import { XMLParser } from "fast-xml-parser";
import type {
  TrafikverketResponse,
  WeatherMeasurepoint,
  WeatherObservation,
  Camera,
  WeatherStationInfo,
  CameraInfo,
} from "../types/trafikverket.js";

export class TrafikverketAPIError extends Error {
  constructor(
    message: string,
    public source?: string,
  ) {
    super(message);
    this.name = "TrafikverketAPIError";
  }
}

export class XMLResponseParser {
  private parser: XMLParser;

  constructor() {
    this.parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      textNodeName: "#text",
      parseAttributeValue: true,
      trimValues: true,
    });
  }

  /**
   * Parse XML response and check for errors
   */
  parse<T extends string>(xmlResponse: string): TrafikverketResponse<T> {
    const parsed = this.parser.parse(xmlResponse) as TrafikverketResponse<T>;

    // Check for API errors
    if (parsed.RESPONSE?.RESULT) {
      const result = parsed.RESPONSE.RESULT;

      // Handle both single object and array cases
      if (result && typeof result === "object") {
        if ("ERROR" in result) {
          // Single result with error
          const error = result as unknown as { ERROR: { MESSAGE?: string; SOURCE?: string } };
          throw new TrafikverketAPIError(
            error.ERROR.MESSAGE || "Unknown API error",
            error.ERROR.SOURCE,
          );
        }

        // Check if it's an array of results
        if (Array.isArray(result)) {
          for (const item of result) {
            if (item && item.ERROR) {
              throw new TrafikverketAPIError(
                item.ERROR.MESSAGE || "Unknown API error",
                item.ERROR.SOURCE,
              );
            }
          }
        }
      }
    }

    return parsed;
  }

  /**
   * Parse WeatherMeasurepoint response
   */
  parseWeatherMeasurepoints(xmlResponse: string): WeatherMeasurepoint[] {
    const response = this.parse<"WeatherMeasurepoint">(xmlResponse);
    const result = response.RESPONSE?.RESULT;

    // Result can be a single object or undefined
    if (!result || typeof result !== "object") {
      return [];
    }

    // If result has WeatherMeasurepoint property
    if ("WeatherMeasurepoint" in result) {
      const wp = result.WeatherMeasurepoint;
      return Array.isArray(wp) ? wp : wp ? [wp] : [];
    }

    // If result itself is the WeatherMeasurepoint array (edge case)
    return [];
  }

  /**
   * Parse WeatherObservation response
   */
  parseWeatherObservations(xmlResponse: string): WeatherObservation[] {
    const response = this.parse<"WeatherObservation">(xmlResponse);
    const result = response.RESPONSE?.RESULT;

    // Result can be a single object or undefined
    if (!result || typeof result !== "object") {
      return [];
    }

    // If result has WeatherObservation property
    if ("WeatherObservation" in result) {
      const wo = result.WeatherObservation;
      return Array.isArray(wo) ? wo : wo ? [wo] : [];
    }

    return [];
  }

  /**
   * Parse Camera response
   */
  parseCameras(xmlResponse: string): Camera[] {
    const response = this.parse<"Camera">(xmlResponse);
    const result = response.RESPONSE?.RESULT;

    // Result can be a single object or undefined
    if (!result || typeof result !== "object") {
      return [];
    }

    // If result has Camera property
    if ("Camera" in result) {
      const cameras = result.Camera;
      return Array.isArray(cameras) ? cameras : cameras ? [cameras] : [];
    }

    return [];
  }

  /**
   * Transform WeatherMeasurepoint to simplified WeatherStationInfo
   */
  transformToWeatherStationInfo(measurepoint: WeatherMeasurepoint): WeatherStationInfo {
    const obs = measurepoint.Observation;

    return {
      id: measurepoint.Id || "",
      name: measurepoint.Name || "",
      location: {
        wgs84: measurepoint.Geometry?.WGS84,
        sweref99tm: measurepoint.Geometry?.SWEREF99TM,
      },
      observation: obs
        ? {
            sampleTime: obs.Sample,
            airTemp: obs.Air?.Temperature?.Value,
            roadTemp: obs.Surface?.Temperature?.Value,
            dewpoint: obs.Air?.Dewpoint?.Value,
            humidity: obs.Air?.RelativeHumidity?.Value,
            visibility: obs.Air?.VisibleDistance?.Value,
            wind:
              obs.Wind && obs.Wind.length > 0
                ? {
                    speed: obs.Wind[0].Speed?.Value,
                    speedMax: obs.Aggregated30minutes?.Wind?.SpeedMax?.Value,
                    direction: obs.Wind[0].Direction?.Value,
                    height: obs.Wind[0].Height,
                  }
                : undefined,
            precipitation: {
              type: obs.Weather?.Precipitation,
              amount: obs.Aggregated30minutes?.Precipitation?.TotalWaterEquivalent?.Value,
              raining: obs.Aggregated30minutes?.Precipitation?.Rain,
              snowing: obs.Aggregated30minutes?.Precipitation?.Snow,
            },
            roadConditions: {
              ice: obs.Surface?.Ice,
              iceDepth: obs.Surface?.IceDepth?.Value,
              snow: obs.Surface?.Snow,
              snowDepth: obs.Surface?.SnowDepth?.Solid?.Value,
              water: obs.Surface?.Water,
              waterDepth: obs.Surface?.WaterDepth?.Value,
            },
          }
        : undefined,
      modifiedTime: measurepoint.ModifiedTime,
    };
  }

  /**
   * Transform Camera to simplified CameraInfo
   */
  transformToCameraInfo(camera: Camera): CameraInfo {
    return {
      id: camera.Id || "",
      name: camera.Name || "",
      active: camera.Active,
      description: camera.Description,
      direction: camera.Direction,
      hasFullSizePhoto: camera.HasFullSizePhoto,
      location: camera.Location,
      photoTime: camera.PhotoTime,
      photoUrl: camera.PhotoUrl,
      status: camera.Status,
      type: camera.Type,
      modifiedTime: camera.ModifiedTime,
    };
  }

  /**
   * Format weather direction from degrees to cardinal direction
   */
  formatWindDirection(degrees?: number): string {
    if (degrees === undefined) return "Unknown";

    const directions = [
      "North",
      "North-Northeast",
      "Northeast",
      "East-Northeast",
      "East",
      "East-Southeast",
      "Southeast",
      "South-Southeast",
      "South",
      "South-Southwest",
      "Southwest",
      "West-Southwest",
      "West",
      "West-Northwest",
      "Northwest",
      "North-Northwest",
    ];

    const index = Math.round(degrees / 22.5) % 16;
    return directions[index];
  }
}
