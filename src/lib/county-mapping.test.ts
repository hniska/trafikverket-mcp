import { describe, it, expect } from "vitest";
import {
  COUNTY_MAPPING,
  getCountyName,
  getCountyNumber,
  listCounties,
} from "./county-mapping.js";

describe("County Mapping", () => {
  describe("COUNTY_MAPPING constant", () => {
    it("should have all 21 Swedish counties", () => {
      expect(Object.keys(COUNTY_MAPPING)).toHaveLength(21);
    });

    it("should have correct county numbers (no 2, 11, 26+)", () => {
      const numbers = Object.keys(COUNTY_MAPPING).map((n) => parseInt(n, 10));
      expect(numbers).not.toContain(2);
      expect(numbers).not.toContain(11);
      expect(numbers).not.toContain(26);
    });

    it("should have county 24 as Västerbotten", () => {
      expect(COUNTY_MAPPING[24]).toBe("Västerbotten");
    });

    it("should have county 1 as Stockholm", () => {
      expect(COUNTY_MAPPING[1]).toBe("Stockholm");
    });
  });

  describe("getCountyName", () => {
    it("should return county name for valid number", () => {
      expect(getCountyName(1)).toBe("Stockholm");
      expect(getCountyName(24)).toBe("Västerbotten");
      expect(getCountyName(14)).toBe("Västra Götaland");
    });

    it("should return undefined for invalid number", () => {
      expect(getCountyName(0)).toBeUndefined();
      expect(getCountyName(2)).toBeUndefined();
      expect(getCountyName(26)).toBeUndefined();
      expect(getCountyName(999)).toBeUndefined();
    });

    it("should handle all valid county numbers", () => {
      const validNumbers = [1, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 17, 18, 19, 20, 21, 22, 23, 24, 25];
      validNumbers.forEach((num) => {
        const name = getCountyName(num);
        expect(name).toBeDefined();
        expect(typeof name).toBe("string");
        expect(name!.length).toBeGreaterThan(0);
      });
    });
  });

  describe("getCountyNumber", () => {
    it("should return county number for valid name", () => {
      expect(getCountyNumber("Stockholm")).toBe(1);
      expect(getCountyNumber("Västerbotten")).toBe(24);
      expect(getCountyNumber("Västra Götaland")).toBe(14);
    });

    it("should be case-insensitive", () => {
      expect(getCountyNumber("stockholm")).toBe(1);
      expect(getCountyNumber("STOCKHOLM")).toBe(1);
      expect(getCountyNumber("StOcKhOlM")).toBe(1);
      expect(getCountyNumber("västerbotten")).toBe(24);
      expect(getCountyNumber("VÄSTERBOTTEN")).toBe(24);
    });

    it("should return undefined for invalid name", () => {
      expect(getCountyNumber("InvalidCounty")).toBeUndefined();
      expect(getCountyNumber("NotACounty")).toBeUndefined();
      expect(getCountyNumber("")).toBeUndefined();
    });

    it("should handle names with special characters", () => {
      expect(getCountyNumber("Scania (Skåne)")).toBe(12);
      expect(getCountyNumber("scania (skåne)")).toBe(12);
    });
  });

  describe("listCounties", () => {
    it("should return array of all counties", () => {
      const counties = listCounties();
      expect(counties).toHaveLength(21);
    });

    it("should have correct structure", () => {
      const counties = listCounties();
      counties.forEach((county) => {
        expect(county).toHaveProperty("number");
        expect(county).toHaveProperty("name");
        expect(typeof county.number).toBe("number");
        expect(typeof county.name).toBe("string");
      });
    });

    it("should be sorted by county number", () => {
      const counties = listCounties();
      const numbers = counties.map((c) => c.number);
      const sorted = [...numbers].sort((a, b) => a - b);
      expect(numbers).toEqual(sorted);
    });

    it("should start with Stockholm and end with Norrbotten", () => {
      const counties = listCounties();
      expect(counties[0].number).toBe(1);
      expect(counties[0].name).toBe("Stockholm");
      expect(counties[counties.length - 1].number).toBe(25);
      expect(counties[counties.length - 1].name).toBe("Norrbotten");
    });

    it("should include Västerbotten with number 24", () => {
      const counties = listCounties();
      const vasterbotten = counties.find((c) => c.name === "Västerbotten");
      expect(vasterbotten).toBeDefined();
      expect(vasterbotten?.number).toBe(24);
    });
  });

  describe("roundtrip conversion", () => {
    it("should convert number to name and back", () => {
      const originalNumber = 24;
      const name = getCountyName(originalNumber);
      const number = getCountyNumber(name!);
      expect(number).toBe(originalNumber);
    });

    it("should handle all counties in roundtrip", () => {
      listCounties().forEach(({ number, name }) => {
        expect(getCountyName(number)).toBe(name);
        expect(getCountyNumber(name)).toBe(number);
      });
    });
  });
});
