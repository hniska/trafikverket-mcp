/**
 * Swedish county (län) mapping between numeric codes (länskod) and names
 * County numbers 1-25 are used by Trafikverket and Statistics Sweden (SCB)
 */

export const COUNTY_MAPPING: Record<number, string> = {
  1: "Stockholm",
  3: "Uppsala",
  4: "Södermanland",
  5: "Östergötland",
  6: "Jönköping",
  7: "Kronoberg",
  8: "Kalmar",
  9: "Gotland",
  10: "Blekinge",
  12: "Scania (Skåne)",
  13: "Halland",
  14: "Västra Götaland",
  17: "Värmland",
  18: "Örebro",
  19: "Västmanland",
  20: "Dalarna",
  21: "Gävleborg",
  22: "Västernorrland",
  23: "Jämtland",
  24: "Västerbotten",
  25: "Norrbotten",
};

/**
 * Get county name from county number
 * @param countyNo - County number (1-25)
 * @returns County name or undefined if not found
 */
export function getCountyName(countyNo: number): string | undefined {
  return COUNTY_MAPPING[countyNo];
}

/**
 * Get county number from county name (case-insensitive)
 * @param countyName - County name
 * @returns County number or undefined if not found
 */
export function getCountyNumber(countyName: string): number | undefined {
  const normalized = countyName.toLowerCase();
  for (const [num, name] of Object.entries(COUNTY_MAPPING)) {
    if (name.toLowerCase() === normalized) {
      return parseInt(num, 10);
    }
  }
  return undefined;
}

/**
 * List all available counties
 * @returns Array of {number, name} pairs sorted by number
 */
export function listCounties(): Array<{ number: number; name: string }> {
  return Object.entries(COUNTY_MAPPING)
    .map(([num, name]) => ({ number: parseInt(num, 10), name }))
    .sort((a, b) => a.number - b.number);
}
