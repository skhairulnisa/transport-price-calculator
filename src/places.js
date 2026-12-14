import { MALAYSIA_LOCATIONS, matchLocalLocation } from './locations.js';

const searchCache = new Map();

function isInMalaysiaBounds(lat, lng) {
  return lat >= 0.8 && lat <= 7.6 && lng >= 99.5 && lng <= 119.5;
}

/**
 * Format Photon GeoJSON feature into a clean place suggestion object.
 */
function formatPhotonFeature(f) {
  const props = f.properties || {};
  const [lng, lat] = f.geometry?.coordinates || [];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const primary =
    props.name ||
    [props.housenumber, props.street].filter(Boolean).join(' ') ||
    props.city ||
    props.district ||
    'Location';

  const subParts = [
    props.street && props.street !== primary ? props.street : null,
    props.district && props.district !== primary ? props.district : null,
    props.city && props.city !== primary ? props.city : null,
    props.state,
    props.postcode,
  ].filter(Boolean);

  // Deduplicate adjacent identical parts
  const uniqueSub = [...new Set(subParts)];
  const secondary = uniqueSub.join(', ') || props.country || 'Malaysia';
  const label =
    uniqueSub.length > 0 && !primary.includes(uniqueSub[0])
      ? `${primary}, ${uniqueSub[0]}`
      : primary;

  return {
    label,
    primary,
    secondary,
    lat,
    lng,
    source: 'live',
  };
}

/**
 * Instant local hub suggestions (0ms, works offline).
 */
export function getLocalPlaceSuggestions(query, limit = 5) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return MALAYSIA_LOCATIONS.slice(0, limit).map((loc) => ({
      label: loc.name,
      primary: loc.name,
      secondary: `${loc.state}, Malaysia`,
      lat: loc.lat,
      lng: loc.lng,
      source: 'hub',
    }));
  }

  const scored = [];
  for (const loc of MALAYSIA_LOCATIONS) {
    const nameL = loc.name.toLowerCase();
    const stateL = loc.state.toLowerCase();
    let score = 0;
    if (nameL === q) score = 100;
    else if (nameL.startsWith(q)) score = 90;
    else if (loc.aliases.some((a) => a.toLowerCase() === q)) score = 88;
    else if (loc.aliases.some((a) => a.toLowerCase().startsWith(q))) score = 80;
    else if (nameL.includes(q)) score = 70;
    else if (loc.aliases.some((a) => a.toLowerCase().includes(q))) score = 60;
    else if (stateL.includes(q)) score = 40;

    if (score > 0) {
      scored.push({
        score,
        place: {
          label: loc.name,
          primary: loc.name,
          secondary: `${loc.state}, Malaysia`,
          lat: loc.lat,
          lng: loc.lng,
          source: 'hub',
        },
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.place);
}

/**
 * Google-Maps-style live place search across any street, building, mall,
 * postcode, or industrial park in Malaysia (Photon + Nominatim fallback).
 */
export async function searchMalaysiaPlaces(query, signal) {
  const clean = String(query || '').trim();
  if (clean.length < 2) return getLocalPlaceSuggestions(clean, 5);

  const cacheKey = clean.toLowerCase();
  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey);
  }

  const localHits = getLocalPlaceSuggestions(clean, 3);
  let liveHits = [];

  // 1. Try Photon (fast OSM autocomplete biased to Malaysia)
  try {
    const photonUrl =
      `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}` +
      `&lat=3.139&lon=101.6869&limit=8&lang=en&bbox=99.5,0.8,119.5,7.6`;
    const res = await fetch(photonUrl, { signal, headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      const features = Array.isArray(data?.features) ? data.features : [];
      liveHits = features
        .map(formatPhotonFeature)
        .filter((p) => p && isInMalaysiaBounds(p.lat, p.lng))
        .slice(0, 6);
    }
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
  }

  // 2. Fallback to Nominatim if Photon returned nothing
  if (liveHits.length === 0) {
    try {
      const nomUrl =
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=my&limit=6&q=${encodeURIComponent(clean)}`;
      const res = await fetch(nomUrl, { signal, headers: { Accept: 'application/json' } });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          liveHits = rows.map((r) => {
            const parts = String(r.display_name || '').split(',').map((s) => s.trim());
            const primary = parts[0] || clean;
            const secondary = parts.slice(1, 4).join(', ') || 'Malaysia';
            return {
              label: parts.slice(0, 2).join(', '),
              primary,
              secondary,
              lat: Number(r.lat),
              lng: Number(r.lon),
              source: 'live',
            };
          });
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  // Merge live hits + local hits without duplicates
  const seen = new Set();
  const merged = [];
  for (const item of [...liveHits, ...localHits]) {
    const key = `${item.primary.toLowerCase()}|${Math.round(item.lat * 20)}|${Math.round(item.lng * 20)}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
    if (merged.length >= 6) break;
  }

  searchCache.set(cacheKey, merged);
  return merged;
}

/**
 * Resolve any free-text location to coordinates { lat, lng, label }.
 */
export async function resolvePlaceCoords(text, existingCoords = null) {
  if (
    existingCoords &&
    Number.isFinite(existingCoords.lat) &&
    Number.isFinite(existingCoords.lng)
  ) {
    return existingCoords;
  }

  const clean = String(text || '').trim();
  if (!clean) return null;

  const local = matchLocalLocation(clean);
  if (local) {
    return { lat: local.lat, lng: local.lng, label: local.name, source: 'hub' };
  }

  try {
    const results = await searchMalaysiaPlaces(clean);
    if (results.length > 0) {
      return {
        lat: results[0].lat,
        lng: results[0].lng,
        label: results[0].label,
        source: results[0].source,
      };
    }
  } catch {
    // Offline or aborted
  }

  return null;
}

/**
 * Reverse geocode coordinates when a user drags a map pin.
 */
export async function reverseGeocodeCoords(lat, lng) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=16&addressdetails=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (data?.display_name) {
        const parts = data.display_name.split(',').map((s) => s.trim());
        return parts.slice(0, 2).join(', ');
      }
    }
  } catch {
    // Ignore offline error
  }
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

/**
 * Fetch exact road-following route geometry, per-leg km, and driving duration via OSRM.
 */
export async function fetchRoadRoute(coordsList) {
  if (!Array.isArray(coordsList) || coordsList.length < 2) return null;

  // Guard against Peninsular <-> East Malaysia sea crossing
  const hasEast = coordsList.some((c) => c.lng > 108);
  const hasWest = coordsList.some((c) => c.lng <= 108);
  if (hasEast && hasWest) {
    return { seaCrossing: true };
  }

  const coordParam = coordsList
    .map((c) => `${Number(c.lng).toFixed(6)},${Number(c.lat).toFixed(6)}`)
    .join(';');

  const url = `https://router.project-osrm.org/route/v1/driving/${coordParam}?overview=full&geometries=geojson&steps=false`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('OSRM routing unavailable');
  const data = await res.json();
  const route = data?.routes?.[0];
  if (!route) return null;

  const legsKm = (route.legs || []).map((leg) =>
    Math.max(1, Math.round((leg.distance || 0) / 100) / 10) // 0.1 km precision, or round nicely
  );
  // Keep clean integer km for readability when >= 5 km
  const cleanLegsKm = legsKm.map((km) => (km >= 5 ? Math.round(km) : Math.max(1, Math.round(km * 10) / 10)));
  const totalKm = Math.round(cleanLegsKm.reduce((s, v) => s + v, 0) * 10) / 10;
  const durationMin = Math.max(5, Math.round((route.duration || 0) / 60));

  // GeoJSON coordinates are [lng, lat] -> convert to [lat, lng] for Leaflet
  const latLngs = (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);

  return {
    legsKm: cleanLegsKm,
    totalKm,
    durationMin,
    latLngs,
    seaCrossing: false,
  };
}
