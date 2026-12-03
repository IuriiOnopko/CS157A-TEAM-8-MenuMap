import React, { useCallback, useEffect, useRef } from "react";
import { CircleMarker, MapContainer, Marker, Rectangle, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapArea, RestaurantSummary } from "../../api/restaurants";
import type { LatLng } from "../../lib/format";
import { searchArea } from "../../lib/mapArea";

type Props = {
  restaurants: RestaurantSummary[];
  /** Pin to highlight because its card in the list is hovered (or the pin itself is). */
  hoveredId: number | null;
  /** Pin last clicked; its card is highlighted in the list. */
  selectedId: number | null;
  /** Restaurant open in the panel; the map flies to it. */
  focused: RestaurantSummary | null;
  userPosition: LatLng | null;
  panelOpen: boolean;
  /** Gets the part of the map to search: at the start, after every pan or zoom, and when the panel opens or closes. */
  onAreaChange: (area: MapArea, capped: boolean) => void;
  /** The searched area when the map is zoomed out too far to search all of it; drawn as a dashed outline. */
  cappedArea: MapArea | null;
  onHover: (id: number | null) => void;
  onSelect: (id: number) => void;
};

// Map images: the standard OpenStreetMap tiles. No API key or account is needed.
// (Stadia Maps and CARTO both answer with "Invalid Authentication" / "API key required" tiles without a key.)
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
// South Bay, where the test restaurants are: the map opens showing all of them
const START_BOUNDS: L.LatLngBoundsExpression = [
  [37.28, -122.33],
  [37.57, -121.88],
];
const NEAR_ME_ZOOM = 12; // about 30 km across on a laptop screen

/**
 * The full-screen restaurant map. Pins grow and pulse when hovered here or in
 * the list; clicking a pin calls onSelect so the list can scroll to it.
 */
export default function RestaurantMap(props: Props) {
  const { restaurants, hoveredId, selectedId, userPosition, cappedArea, onHover, onSelect } = props;
  const markers = useRef(new Map<number, L.Marker>());

  // Restyle pins in place instead of swapping their icons: a new icon element under the
  // cursor would fire mouseout/mouseover again and make the hover flicker
  useEffect(() => {
    markers.current.forEach((marker, id) => {
      const state: PinState = id === selectedId ? "selected" : id === hoveredId ? "hovered" : "idle";
      const element = marker.getElement();
      element?.querySelector(".mm-pin")?.setAttribute("class", `mm-pin mm-pin--${state}`);
      // Pins are focusable buttons (Leaflet's keyboard option), so give each one its restaurant's name
      element?.setAttribute("aria-label", restaurants.find((r) => r.id === id)?.name ?? "Restaurant");
      marker.setZIndexOffset(state === "idle" ? 0 : 1000);
    });
  }, [hoveredId, selectedId, restaurants]);

  // Hovering a card shows that pin's name label, the same as hovering the pin
  useEffect(() => {
    if (hoveredId === null) return;
    const marker = markers.current.get(hoveredId);
    marker?.openTooltip();
    return () => {
      marker?.closeTooltip();
    };
  }, [hoveredId]);

  return (
    <MapContainer
      bounds={START_BOUNDS}
      boundsOptions={framePadding(props.panelOpen)}
      minZoom={3}
      worldCopyJump // dragging past the edge of the world jumps back, so the pins stay visible
      zoomControl={false}
      className="h-full w-full"
    >
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
      <ZoomButtons {...props} />
      <MoveMap {...props} />
      <ReportArea {...props} />

      {cappedArea && (
        <Rectangle
          bounds={[
            [cappedArea.south, cappedArea.west],
            [cappedArea.north, cappedArea.east],
          ]}
          interactive={false}
          pathOptions={{ color: "#2F6F4E", weight: 2, dashArray: "6 8", fill: false }}
        />
      )}

      {restaurants.map((r) => (
        <Marker
          key={r.id}
          position={[r.lat, r.lng]}
          icon={PIN_ICON}
          alt={r.name}
          ref={(marker) => {
            if (marker) markers.current.set(r.id, marker);
            else markers.current.delete(r.id);
          }}
          eventHandlers={{
            click: () => onSelect(r.id),
            mouseover: () => onHover(r.id),
            mouseout: () => onHover(null),
          }}
        >
          <Tooltip direction="top" offset={[0, -4]} className="mm-tooltip">
            {r.name}
          </Tooltip>
        </Marker>
      ))}

      {userPosition && (
        <CircleMarker
          center={[userPosition.lat, userPosition.lng]}
          radius={8}
          pathOptions={{ color: "#FFFFFF", weight: 3, fillColor: "#2563EB", fillOpacity: 1 }}
        >
          <Tooltip direction="top">You are here</Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  );
}

/**
 * Moves the map: to the restaurant open in the panel, or to the user when "Near me" is turned on.
 * The results never move it, since what the map shows is what gets searched.
 */
function MoveMap({ focused, userPosition, panelOpen }: Props) {
  const map = useMap();

  // Read through a ref so each move starts only when its own value changes, not on every render
  const latest = useRef({ focused, userPosition, panelOpen });
  latest.current = { focused, userPosition, panelOpen };

  // Keeps the zoom, so going back to the list shows the restaurants around this one
  const focusedId = focused?.id;
  useEffect(() => {
    const { focused, panelOpen } = latest.current;
    if (!focused) return;
    const at: L.LatLngTuple = [focused.lat, focused.lng];
    map.flyToBounds([at, at], { ...framePadding(panelOpen), maxZoom: map.getZoom(), duration: 0.8 });
  }, [focusedId, map]);

  const located = userPosition !== null;
  useEffect(() => {
    const { userPosition, panelOpen } = latest.current;
    if (!userPosition) return;
    const at: L.LatLngTuple = [userPosition.lat, userPosition.lng];
    map.flyToBounds([at, at], { ...framePadding(panelOpen), maxZoom: NEAR_ME_ZOOM, duration: 0.8 });
  }, [located, map]);

  return null;
}

/** Tells the page which part of the map to search: at the start, after every pan or zoom, and when the panel opens or closes. */
function ReportArea({ panelOpen, onAreaChange }: Props) {
  const map = useMap();

  const latest = useRef({ panelOpen, onAreaChange });
  latest.current = { panelOpen, onAreaChange };

  const report = useCallback(() => {
    const { panelOpen, onAreaChange } = latest.current;
    const box = uncoveredBox(map, panelOpen);
    const middle = map.containerPointToLatLng(box.getCenter());
    const { area, capped } = searchArea(toDegrees(map, box), middle);
    onAreaChange(area, capped);
  }, [map]);

  // moveend comes once at the end of every drag, zoom or flight
  useEffect(() => {
    map.on("moveend resize", report);
    return () => {
      map.off("moveend resize", report);
    };
  }, [map, report]);

  // Also right away, and whenever the panel slides in or out
  useEffect(() => {
    report();
  }, [panelOpen, report]);

  return null;
}

/**
 * The + and − buttons. Leaflet's own zoom around the middle of the whole screen, which is partly
 * under the panel. These zoom around the middle of the part beside it, so what you are looking at
 * stays in the middle and inside the searched area. They use Leaflet's CSS classes, so they look the same.
 */
function ZoomButtons({ panelOpen }: Props) {
  const map = useMap();

  const latest = useRef(panelOpen);
  latest.current = panelOpen;

  // The place kept in the middle of the uncovered part while only these buttons move the map.
  // Reading it off the screen before every zoom would round it to whole pixels each time,
  // and the view would creep (by about 200 px after zooming all the way out and back)
  const kept = useRef<L.LatLng | null>(null);

  // The middle moves when the panel slides in or out
  useEffect(() => {
    kept.current = null;
  }, [panelOpen]);

  useEffect(() => {
    // Any other move (a drag, the scroll wheel, flying to a restaurant) or a resize starts over from the screen
    let zooming = false;
    const forget = () => {
      if (!zooming) kept.current = null;
    };
    const zoomed = () => {
      zooming = false;
    };
    map.on("movestart resize", forget);
    map.on("moveend", zoomed);

    // Shift-click zooms 3 steps, like Leaflet's buttons
    const zoomBy = (steps: number, e: MouseEvent) => {
      const from = map.getZoom();
      const to = Math.min(Math.max(from + steps * (e.shiftKey ? 3 : 1), map.getMinZoom()), map.getMaxZoom());
      if (to === from) return;

      const box = uncoveredBox(map, latest.current);
      kept.current = kept.current ?? map.containerPointToLatLng(box.getCenter());

      // The center that puts the kept place back at the middle of the uncovered part
      const offset = box.getCenter().subtract(map.getSize().divideBy(2));
      zooming = true;
      map.setView(map.unproject(map.project(kept.current, to).subtract(offset), to), to);
    };

    const bar = L.DomUtil.create("div", "leaflet-control-zoom leaflet-bar");
    const zoomIn = zoomButton(bar, "in", "+", "Zoom in", (e) => zoomBy(1, e));
    const zoomOut = zoomButton(bar, "out", "−", "Zoom out", (e) => zoomBy(-1, e));
    L.DomEvent.disableClickPropagation(bar); // clicking fast on a button shouldn't double-click zoom the map

    // Grayed out at the closest and the farthest zoom
    const updateDisabled = () => {
      setDisabled(zoomIn, map.getZoom() >= map.getMaxZoom());
      setDisabled(zoomOut, map.getZoom() <= map.getMinZoom());
    };
    updateDisabled();
    map.on("zoomend zoomlevelschange", updateDisabled);

    const control = new L.Control({ position: "bottomright" });
    control.onAdd = () => bar;
    control.addTo(map);

    return () => {
      map.off("movestart resize", forget);
      map.off("moveend", zoomed);
      map.off("zoomend zoomlevelschange", updateDisabled);
      control.remove();
    };
  }, [map]);

  return null;
}

function zoomButton(
  bar: HTMLElement,
  direction: "in" | "out",
  symbol: string,
  label: string,
  onClick: (e: MouseEvent) => void
): HTMLAnchorElement {
  const button = L.DomUtil.create("a", `leaflet-control-zoom-${direction}`, bar);
  button.href = "#";
  button.title = label;
  button.setAttribute("role", "button");
  button.setAttribute("aria-label", label);
  button.innerHTML = `<span aria-hidden="true">${symbol}</span>`;

  L.DomEvent.on(button, "click", (e) => {
    L.DomEvent.stop(e); // no jump to "#", and the map doesn't see the click
    onClick(e as MouseEvent);
  });

  return button;
}

function setDisabled(button: HTMLElement, disabled: boolean) {
  button.classList.toggle("leaflet-disabled", disabled);
  button.setAttribute("aria-disabled", String(disabled));
}

/**
 * The part of the map not hidden under the floating panel, in pixels from the map's top-left corner
 * (the panel is on the left on wide screens, at the bottom on phones).
 */
function uncoveredBox(map: L.Map, panelOpen: boolean): L.Bounds {
  const size = map.getSize();
  const wide = window.innerWidth >= 768;

  // The panel is 16px from the left and 384px wide (left-4, w-96). On phones it is 55% of the
  // height plus 8px from the bottom, or just its 68px handle when closed
  const left = wide && panelOpen ? 400 : 0;
  const bottom = wide ? 0 : panelOpen ? window.innerHeight * 0.55 + 8 : 76;

  // Too small a window to leave much map uncovered: use all of it
  if (size.x - left < 120 || size.y - bottom < 120) {
    return L.bounds([0, 0], [size.x, size.y]);
  }

  return L.bounds([left, 0], [size.x, size.y - bottom]);
}

/** A box of the map in degrees instead of pixels. */
function toDegrees(map: L.Map, box: L.Bounds): MapArea {
  const northWest = map.containerPointToLatLng(box.getTopLeft());
  const southEast = map.containerPointToLatLng(box.getBottomRight());
  return { south: southEast.lat, west: northWest.lng, north: northWest.lat, east: southEast.lng };
}

/** Keeps pins out from under the floating panel: on the left on wide screens, at the bottom on phones. */
function framePadding(panelOpen: boolean): L.FitBoundsOptions {
  if (window.innerWidth >= 768) {
    return { paddingTopLeft: [panelOpen ? 440 : 64, 64], paddingBottomRight: [64, 64] };
  }
  return { paddingTopLeft: [32, 32], paddingBottomRight: [32, panelOpen ? window.innerHeight * 0.55 + 24 : 96] };
}

type PinState = "idle" | "hovered" | "selected";

// Teardrop pin with a fork and knife; its color comes from CSS (see .mm-pin in index.css)
const PIN_SVG = `
<svg viewBox="0 0 36 46" width="36" height="46" aria-hidden="true">
  <path d="M18 44.5S33 31.2 33 18.5C33 10 26.3 3.5 18 3.5S3 10 3 18.5C3 31.2 18 44.5 18 44.5Z"
        fill="currentColor" stroke="#FFFFFF" stroke-width="2.5"/>
  <g fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12.5 11.5v4.2a2 2 0 0 0 4 0v-4.2M14.5 17.7v8"/>
    <path d="M23 25.7V11.5c-1.9 1-2.9 3.2-2.9 6.4H23"/>
  </g>
</svg>`;

const PIN_ICON = L.divIcon({
  className: "", // drop Leaflet's default white square behind div icons
  html: `<div class="mm-pin mm-pin--idle"><span class="mm-pin-ring"></span>${PIN_SVG}</div>`,
  iconSize: [36, 46],
  iconAnchor: [18, 45],
  tooltipAnchor: [0, -44],
});
