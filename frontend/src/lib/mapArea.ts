import type { MapArea } from "../api/restaurants";
import type { LatLng } from "./format";

/** The widest and tallest area searched, in degrees (1.5 degrees is about 165 km north to south). Same as MAX_AREA_DEGREES in RestaurantServlet. */
export const MAX_AREA_DEGREES = 1.5;

/**
 * Turns the part of the map on screen into the area to search. A map zoomed out further than
 * MAX_AREA_DEGREES is searched only that much around the middle of the screen, and capped is then true.
 *
 * middle is the point in the middle of the screen. It isn't halfway between the north and south
 * edges in degrees: the map stretches the north-south direction more the further it is from the
 * equator, so on a zoomed-out map the middle of the screen is closer to the edge nearer the pole.
 */
export function searchArea(shown: MapArea, middle: LatLng): { area: MapArea; capped: boolean } {
  const half = MAX_AREA_DEGREES / 2;
  const tooTall = shown.north - shown.south > MAX_AREA_DEGREES;
  const tooWide = shown.east - shown.west > MAX_AREA_DEGREES;
  // Leaflet keeps counting past ±180 when the map is dragged around the world
  const shift = wrapLongitude(middle.lng) - middle.lng;

  const south = tooTall ? Math.max(shown.south, middle.lat - half) : shown.south;
  const north = tooTall ? Math.min(shown.north, middle.lat + half) : shown.north;
  const west = tooWide ? middle.lng - half : shown.west;
  const east = tooWide ? middle.lng + half : shown.east;

  return {
    area: {
      south: clamp(round(south), -90, 90),
      west: clamp(round(west + shift), -180, 180),
      north: clamp(round(north), -90, 90),
      east: clamp(round(east + shift), -180, 180),
    },
    capped: tooTall || tooWide,
  };
}

export function sameArea(a: MapArea, b: MapArea): boolean {
  return a.south === b.south && a.west === b.west && a.north === b.north && a.east === b.east;
}

// Rounded to 4 decimals (about 11 m), so tiny moves don't start a new search
function round(degrees: number): number {
  return Math.round(degrees * 10000) / 10000;
}

function wrapLongitude(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
