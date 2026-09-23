import { describe, it, expect } from "vitest";
import { XMLResponseParser, TrafikverketAPIError } from "./xml-parser.js";

describe("TrafikverketAPIError", () => {
  it("should create error with message", () => {
    const error = new TrafikverketAPIError("Test error");
    expect(error.message).toBe("Test error");
    expect(error.name).toBe("TrafikverketAPIError");
  });

  it("should create error with message and source", () => {
    const error = new TrafikverketAPIError("Test error", "TestSource");
    expect(error.message).toBe("Test error");
    expect(error.source).toBe("TestSource");
  });

  it("should be instanceof Error", () => {
    const error = new TrafikverketAPIError("Test");
    expect(error).toBeInstanceOf(Error);
  });
});

describe("XMLResponseParser", () => {
  const parser = new XMLResponseParser();

  describe("formatWindDirection", () => {
    it("should format 0 degrees as North", () => {
      const direction = parser.formatWindDirection(0);
      expect(direction).toBe("North");
    });

    it("should format 90 degrees as East", () => {
      const direction = parser.formatWindDirection(90);
      expect(direction).toBe("East");
    });

    it("should format 180 degrees as South", () => {
      const direction = parser.formatWindDirection(180);
      expect(direction).toBe("South");
    });

    it("should format 270 degrees as West", () => {
      const direction = parser.formatWindDirection(270);
      expect(direction).toBe("West");
    });

    it("should format 45 degrees as Northeast", () => {
      const direction = parser.formatWindDirection(45);
      expect(direction).toBe("Northeast");
    });

    it("should handle intermediate angles with rounding", () => {
      const direction = parser.formatWindDirection(22.5);
      expect(direction).toBe("North-Northeast");
    });

    it("should wrap around at 360 degrees", () => {
      const direction = parser.formatWindDirection(360);
      expect(direction).toBe("North");
    });

    it("should wrap around values greater than 360", () => {
      const direction = parser.formatWindDirection(450);
      // 450 % 360 = 90, which should be East
      expect(direction).toBe("East");
    });

    it("should return Unknown for undefined value", () => {
      const direction = parser.formatWindDirection(undefined);
      expect(direction).toBe("Unknown");
    });

    it("should handle all 16 cardinal directions", () => {
      const directions = [
        { degrees: 0, expected: "North" },
        { degrees: 22.5, expected: "North-Northeast" },
        { degrees: 45, expected: "Northeast" },
        { degrees: 67.5, expected: "East-Northeast" },
        { degrees: 90, expected: "East" },
        { degrees: 112.5, expected: "East-Southeast" },
        { degrees: 135, expected: "Southeast" },
        { degrees: 157.5, expected: "South-Southeast" },
        { degrees: 180, expected: "South" },
        { degrees: 202.5, expected: "South-Southwest" },
        { degrees: 225, expected: "Southwest" },
        { degrees: 247.5, expected: "West-Southwest" },
        { degrees: 270, expected: "West" },
        { degrees: 292.5, expected: "West-Northwest" },
        { degrees: 315, expected: "Northwest" },
        { degrees: 337.5, expected: "North-Northwest" },
      ];

      for (const { degrees, expected } of directions) {
        const direction = parser.formatWindDirection(degrees);
        expect(direction).toBe(expected);
      }
    });
  });

  describe("transformToWeatherStationInfo", () => {
    it("should transform weather measurepoint to station info", () => {
      const measurepoint = {
        Id: "123",
        Name: "Stockholm",
        ModifiedTime: "2024-01-01T12:00:00Z",
        Geometry: {
          WGS84: "59.3293,18.0686",
          SWEREF99TM: "6579457,674434",
        },
        Observation: {
          Sample: "2024-01-01T12:00:00Z",
          Air: {
            Temperature: { Value: 5.2 },
            Dewpoint: { Value: 2.1 },
            RelativeHumidity: { Value: 80 },
            VisibleDistance: { Value: 10000 },
          },
          Surface: {
            Temperature: { Value: 3.5 },
            Ice: false,
            Snow: true,
          },
          Wind: [
            {
              Speed: { Value: 3.5 },
              Direction: { Value: 180 },
              Height: 10,
            },
          ],
          Weather: {
            Precipitation: "Rain",
          },
          Aggregated30minutes: {
            Precipitation: {
              Rain: true,
              Snow: false,
              TotalWaterEquivalent: { Value: 2.5 },
            },
          },
        },
      };

      const info = parser.transformToWeatherStationInfo(measurepoint);

      expect(info.id).toBe("123");
      expect(info.name).toBe("Stockholm");
      expect(info.location.wgs84).toBe("59.3293,18.0686");
      expect(info.observation?.airTemp).toBe(5.2);
      expect(info.observation?.roadTemp).toBe(3.5);
      expect(info.observation?.wind?.speed).toBe(3.5);
    });

    it("should handle missing observation data", () => {
      const measurepoint = {
        Id: "123",
        Name: "Test",
        ModifiedTime: "2024-01-01T12:00:00Z",
        Geometry: {
          WGS84: "0,0",
        },
      };

      const info = parser.transformToWeatherStationInfo(measurepoint);

      expect(info.id).toBe("123");
      expect(info.name).toBe("Test");
      expect(info.observation).toBeUndefined();
    });

    it("should handle missing wind data", () => {
      const measurepoint = {
        Id: "123",
        Name: "Test",
        Observation: {
          Sample: "2024-01-01T12:00:00Z",
          Wind: [],
        },
      };

      const info = parser.transformToWeatherStationInfo(measurepoint);

      expect(info.observation?.wind).toBeUndefined();
    });

    it("should handle undefined optional fields", () => {
      const measurepoint = {
        Id: "123",
        Name: "Test",
        Observation: {
          Sample: "2024-01-01T12:00:00Z",
        },
      };

      const info = parser.transformToWeatherStationInfo(measurepoint);

      expect(info.observation?.airTemp).toBeUndefined();
      expect(info.observation?.wind).toBeUndefined();
    });

    it("should extract weather condition details", () => {
      const measurepoint = {
        Id: "1",
        Name: "Test",
        Observation: {
          Sample: "2024-01-01T12:00:00Z",
          Aggregated30minutes: {
            Precipitation: {
              Rain: true,
              Snow: false,
              TotalWaterEquivalent: { Value: 1.5 },
            },
          },
          Weather: {
            Precipitation: "Rain",
          },
        },
      };

      const info = parser.transformToWeatherStationInfo(measurepoint);

      expect(info.observation?.precipitation?.type).toBe("Rain");
      expect(info.observation?.precipitation?.amount).toBe(1.5);
      expect(info.observation?.precipitation?.raining).toBe(true);
      expect(info.observation?.precipitation?.snowing).toBe(false);
    });

    it("should extract road conditions", () => {
      const measurepoint = {
        Id: "1",
        Name: "Test",
        Observation: {
          Sample: "2024-01-01T12:00:00Z",
          Surface: {
            Ice: true,
            IceDepth: { Value: 5 },
            Snow: true,
            SnowDepth: { Solid: { Value: 10 } },
            Water: false,
            WaterDepth: { Value: 0 },
          },
        },
      };

      const info = parser.transformToWeatherStationInfo(measurepoint);

      expect(info.observation?.roadConditions?.ice).toBe(true);
      expect(info.observation?.roadConditions?.iceDepth).toBe(5);
      expect(info.observation?.roadConditions?.snow).toBe(true);
      expect(info.observation?.roadConditions?.snowDepth).toBe(10);
      expect(info.observation?.roadConditions?.water).toBe(false);
    });
  });

  describe("transformToCameraInfo", () => {
    it("should transform camera to camera info with photo URLs", () => {
      const camera = {
        Id: "cam-123",
        Name: "E4 Stockholm North",
        Direction: "North",
        Location: "E4, Stockholm",
        PhotoUrl: "https://api.trafikinfo.trafikverket.se/v1/Images/Camera_123.jpg",
        PhotoTime: "2024-01-01T12:00:00+01:00",
        Status: "Active",
        Type: "Road",
        HasFullSizePhoto: true,
        Active: true,
        ModifiedTime: "2024-01-01T12:00:00Z",
      };

      const info = parser.transformToCameraInfo(camera);

      expect(info.id).toBe("cam-123");
      expect(info.name).toBe("E4 Stockholm North");
      expect(info.direction).toBe("North");
      expect(info.location?.text).toBe("E4, Stockholm");
      expect(info.photoUrl).toBe("https://api.trafikinfo.trafikverket.se/v1/Images/Camera_123.jpg");
      expect(info.photoTime).toBe("2024-01-01T12:00:00+01:00");
      expect(info.hasFullSizePhoto).toBe(true);
      expect(info.status).toBe("Active");
      expect(info.type).toBe("Road");
    });

    it("should handle missing optional fields in camera", () => {
      const camera = {
        Id: "cam-1",
        Name: "Test Camera",
        Location: "Test Location",
      };

      const info = parser.transformToCameraInfo(camera);

      expect(info.id).toBe("cam-1");
      expect(info.name).toBe("Test Camera");
      expect(info.location?.text).toBe("Test Location");
      expect(info.photoUrl).toBeUndefined();
      expect(info.direction).toBeUndefined();
    });

    it("should extract photo information when available", () => {
      const camera = {
        Id: "cam-1",
        Name: "Test",
        PhotoUrl: "https://example.com/photo.jpg",
        PhotoTime: "2024-01-01T10:00:00+01:00",
        HasFullSizePhoto: true,
      };

      const info = parser.transformToCameraInfo(camera);

      expect(info.photoUrl).toBe("https://example.com/photo.jpg");
      expect(info.photoTime).toBe("2024-01-01T10:00:00+01:00");
      expect(info.hasFullSizePhoto).toBe(true);
    });
  });

  describe("transformToSituationInfo", () => {
    it("should transform situation with single deviation", () => {
      const situation = {
        Id: "sit-123",
        Geometry: {
          WGS84: "59.3293,18.0686",
        },
        Deviation: [
          {
            Id: "dev-1",
            Header: "Accident",
            Message: "Two vehicle collision on E4",
            MessageType: "Olycka",
            SeverityCode: 4,
            RoadNumber: "E4",
            LocationDescriptor: "Stockholm North",
            StartTime: "2024-01-01T10:00:00Z",
            EndTime: "2024-01-01T12:00:00Z",
          },
        ],
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos).toHaveLength(1);
      expect(infos[0].id).toBe("sit-123");
      expect(infos[0].header).toBe("Accident");
      expect(infos[0].message).toBe("Two vehicle collision on E4");
      expect(infos[0].type).toBe("Olycka");
      expect(infos[0].severity).toBe(4);
      expect(infos[0].roadNumber).toBe("E4");
      expect(infos[0].location).toBe("Stockholm North");
      expect(infos[0].coordinates).toBe("59.3293,18.0686");
    });

    it("should transform situation with multiple deviations", () => {
      const situation = {
        Id: "sit-456",
        Deviation: [
          {
            Header: "Roadwork",
            MessageType: "Vägarbete",
            SeverityCode: 2,
            RoadNumber: "45",
            LocationDescriptor: "Section A",
          },
          {
            Header: "Obstacle",
            MessageType: "Hinder",
            SeverityCode: 3,
            RoadNumber: "45",
            LocationDescriptor: "Section B",
          },
        ],
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos).toHaveLength(2);
      expect(infos[0].header).toBe("Roadwork");
      expect(infos[0].severity).toBe(2);
      expect(infos[1].header).toBe("Obstacle");
      expect(infos[1].severity).toBe(3);
      // Both should have same road and situation ID
      expect(infos[0].roadNumber).toBe("45");
      expect(infos[1].roadNumber).toBe("45");
    });

    it("should handle situation with no deviations", () => {
      const situation = {
        Id: "sit-empty",
        RoadNumber: "E20",
        Deviation: [],
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos).toHaveLength(0);
    });

    it("should use default values for missing fields", () => {
      const situation = {
        Id: "sit-789",
        Deviation: [
          {
            // Only required fields
          },
        ],
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos).toHaveLength(1);
      expect(infos[0].id).toBe("sit-789");
      expect(infos[0].header).toBe("No information");
      expect(infos[0].type).toBe("Annat");
      expect(infos[0].message).toBeUndefined();
      expect(infos[0].severity).toBeUndefined();
      expect(infos[0].roadNumber).toBeUndefined();
    });

    it("should handle undefined deviation array", () => {
      const situation = {
        Id: "sit-undefined",
        RoadNumber: "E6",
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos).toHaveLength(0);
    });

    it("should extract all deviation details when present", () => {
      const situation = {
        Id: "sit-detail",
        RoadNumber: "E8",
        Geometry: {
          WGS84: "65.5,22.2",
        },
        Deviation: [
          {
            Header: "Road Closure",
            Message: "E8 closed due to accident",
            MessageCode: "CLOSURE_001",
            MessageType: "Olycka",
            SeverityCode: 5,
            LocationDescriptor: "Between exits 40 and 45",
            StartTime: "2024-01-01T08:30:00Z",
            EndTime: "2024-01-01T18:00:00Z",
            IconId: "icon-closure",
            RoadNumber: "E8",
          },
        ],
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos[0].header).toBe("Road Closure");
      expect(infos[0].message).toBe("E8 closed due to accident");
      expect(infos[0].type).toBe("Olycka");
      expect(infos[0].severity).toBe(5);
      expect(infos[0].roadNumber).toBe("E8");
      expect(infos[0].location).toBe("Between exits 40 and 45");
      expect(infos[0].startTime).toBe("2024-01-01T08:30:00Z");
      expect(infos[0].endTime).toBe("2024-01-01T18:00:00Z");
      expect(infos[0].coordinates).toBe("65.5,22.2");
    });
  });

  describe("transformToSituationInfo (schema 1.6)", () => {
    it("should take coordinates and numeric road number from the deviation", () => {
      const situation = {
        Id: "sit-16",
        Deviation: [
          {
            Header: "Vägarbete",
            RoadNumber: "E 4",
            RoadNumberNumeric: 4,
            Geometry: { WGS84: "POINT (18.44 60.35)" },
          },
        ],
      };

      const infos = parser.transformToSituationInfo(situation);

      expect(infos[0].coordinates).toBe("POINT (18.44 60.35)");
      expect(infos[0].roadNumberNumeric).toBe(4);
    });
  });

  describe("transformToRoadConditionInfo", () => {
    it("should map condition text and info", () => {
      const info = parser.transformToRoadConditionInfo({
        Id: "4125",
        RoadNumber: "E 4",
        LocationText: "E 4 Sundsvall - Gnarp",
        ConditionCode: 1,
        ConditionText: "Normalt",
        ConditionInfo: ["Torrt"],
        StartTime: "2026-05-04T00:00:03.443+02:00",
      });

      expect(info.roadNumber).toBe("E 4");
      expect(info.location).toBe("E 4 Sundsvall - Gnarp");
      expect(info.condition).toBe("Normalt");
      expect(info.conditionCode).toBe(1);
      expect(info.conditionInfo).toEqual(["Torrt"]);
      expect(info.startTime).toBe("2026-05-04T00:00:03.443+02:00");
    });

    it("should normalize a single ConditionInfo value to an array", () => {
      const info = parser.transformToRoadConditionInfo({ Id: "1", ConditionInfo: "Is" as unknown as string[] });

      expect(info.conditionInfo).toEqual(["Is"]);
    });
  });

  describe("parseSituations - E-road numbers", () => {
    it("should keep 'E4' as a string instead of parsing it as scientific notation", () => {
      const xml = `<RESPONSE><RESULT><Situation><Deviation><RoadNumber>E4</RoadNumber><RoadNumberNumeric>4</RoadNumberNumeric></Deviation></Situation></RESULT></RESPONSE>`;

      const [situation] = parser.parseSituations(xml);
      const [info] = parser.transformToSituationInfo(situation);

      expect(info.roadNumber).toBe("E4");
      expect(info.roadNumberNumeric).toBe(4);
    });
  });

  describe("transformToSituationInfo - header fallback", () => {
    it("should fall back to MessageCode when Header is missing", () => {
      const [info] = parser.transformToSituationInfo({
        Id: "s",
        Deviation: [{ MessageCode: "Beläggningsarbete", MessageType: "Vägarbete" }],
      });

      expect(info.header).toBe("Beläggningsarbete");
    });
  });
});
