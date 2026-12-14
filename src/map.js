/**
 * Interactive Google-Maps-style Street Map powered by Leaflet + Carto Voyager / OpenStreetMap.
 * Supports real road-following polylines, draggable A / 1..N / B pins, click-to-set pin,
 * map style switcher, and graceful offline SVG fallback when Leaflet CDN is unavailable.
 */

const TILE_LAYERS = {
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18,
  },
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class InteractiveRouteMap {
  constructor(containerEl, { onPinDragEnd } = {}) {
    this.containerEl = containerEl;
    this.onPinDragEnd = onPinDragEnd;
    this.map = null;
    this.tileLayer = null;
    this.currentStyle = 'osm';
    this.routeLayerGroup = null;
    this.lastBounds = null;
    this.isLeafletReady = false;
    this._initLeaflet();
  }

  _initLeaflet() {
    if (typeof window === 'undefined' || !window.L || !this.containerEl) {
      this.isLeafletReady = false;
      return;
    }

    const L = window.L;
    this.containerEl.innerHTML = '';

    this.map = L.map(this.containerEl, {
      center: [3.10, 101.58], // Klang Valley default
      zoom: 11,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    this.setTileStyle('osm');
    this.routeLayerGroup = L.layerGroup().addTo(this.map);
    this.isLeafletReady = true;
  }

  setTileStyle(styleKey) {
    if (!this.map || !window.L) return;
    const cfg = TILE_LAYERS[styleKey] || TILE_LAYERS.osm;
    if (this.tileLayer) {
      this.map.removeLayer(this.tileLayer);
    }
    this.currentStyle = styleKey;
    this.tileLayer = window.L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(this.map);
  }

  toggleStyle() {
    const next = this.currentStyle === 'osm' ? 'satellite' : 'osm';
    this.setTileStyle(next);
    return next;
  }

  recenter() {
    if (this.map && this.lastBounds) {
      this.map.fitBounds(this.lastBounds, { padding: [56, 56], maxZoom: 14 });
    }
  }

  invalidateSize() {
    if (this.map) {
      setTimeout(() => this.map.invalidateSize(), 60);
    }
  }

  /**
   * Render waypoints and route geometry onto Leaflet map (or fallback SVG if offline).
   * waypoints: [{ role: 'pickup'|'stop'|'dest', index, tag, label, lat, lng, kmFromPrev }]
   * routeLatLngs: optional [[lat, lng], ...] from OSRM road router
   */
  update({ waypoints, routeLatLngs = null, tripType = 'one-way' }) {
    if (!this.isLeafletReady) {
      this._renderOfflineFallback(waypoints, tripType);
      return;
    }

    const L = window.L;
    this.routeLayerGroup.clearLayers();

    const validWaypoints = waypoints.filter(
      (w) => Number.isFinite(w.lat) && Number.isFinite(w.lng)
    );

    if (validWaypoints.length === 0) {
      this.lastBounds = null;
      this.map.setView([3.139, 101.6869], 10);
      return;
    }

    // 1. Draw road route polyline (OSRM real road geometry or curved fallback line)
    const lineCoords =
      Array.isArray(routeLatLngs) && routeLatLngs.length >= 2
        ? routeLatLngs
        : validWaypoints.map((w) => [w.lat, w.lng]);

    if (lineCoords.length >= 2) {
      // Crisp white outer casing (Google Maps / Lalamove look)
      L.polyline(lineCoords, {
        color: '#ffffff',
        weight: 9,
        opacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(this.routeLayerGroup);

      // Signal Orange inner route line
      L.polyline(lineCoords, {
        color: '#f16622',
        weight: 5,
        opacity: 0.95,
        dashArray: tripType !== 'one-way' ? '10, 7' : null,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(this.routeLayerGroup);
    }

    // 2. Draw interactive draggable pins (A, 1..N, B)
    validWaypoints.forEach((wp) => {
      const markerClass =
        wp.role === 'pickup'
          ? 'lala-pin pickup'
          : wp.role === 'dest' || wp.role === 'drop'
          ? 'lala-pin dest'
          : 'lala-pin stop';

      const shortName =
        wp.label && wp.label.length > 26
          ? `${wp.label.slice(0, 25)}…`
          : wp.label || wp.tag;

      const icon = L.divIcon({
        className: 'lala-pin-wrapper',
        html: `
          <div class="${markerClass}">
            <span class="pin-circle">${escapeHtml(wp.tag)}</span>
            <span class="pin-label">${escapeHtml(shortName)}</span>
          </div>
        `,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([wp.lat, wp.lng], {
        icon,
        draggable: true,
        autoPan: true,
      }).addTo(this.routeLayerGroup);

      marker.on('dragend', (ev) => {
        const pos = ev.target.getLatLng();
        if (typeof this.onPinDragEnd === 'function') {
          this.onPinDragEnd({
            role: wp.role,
            index: wp.index,
            lat: pos.lat,
            lng: pos.lng,
          });
        }
      });
    });

    // 3. Auto-fit bounds cleanly
    const boundsPoints = lineCoords.length >= 2 ? lineCoords : validWaypoints.map((w) => [w.lat, w.lng]);
    this.lastBounds = L.latLngBounds(boundsPoints);
    if (this.lastBounds.isValid()) {
      this.map.fitBounds(this.lastBounds, { padding: [64, 56], maxZoom: 14 });
    }
  }

  /**
   * Clean offline schematic fallback when Leaflet CDN is unreachable.
   */
  _renderOfflineFallback(waypoints, tripType) {
    const W = 720;
    const H = 310;
    const padX = 95;
    const padY = 66;

    const allCoords = waypoints.every(
      (w) => Number.isFinite(w.lat) && Number.isFinite(w.lng)
    );
    let points = [];

    if (allCoords && waypoints.length >= 2) {
      const lats = waypoints.map((w) => w.lat);
      const lngs = waypoints.map((w) => w.lng);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const spanLat = Math.max(0.18, maxLat - minLat);
      const spanLng = Math.max(0.28, maxLng - minLng);

      points = waypoints.map((w, idx) => {
        let x = padX + ((w.lng - minLng) / spanLng) * (W - padX * 2);
        let y = H - padY - ((w.lat - minLat) / spanLat) * (H - padY * 2);
        if (maxLat - minLat < 0.01 && maxLng - minLng < 0.01) {
          x = padX + (idx / Math.max(1, waypoints.length - 1)) * (W - padX * 2);
          y = H / 2;
        }
        return { ...w, x: Math.round(x), y: Math.round(y) };
      });
    } else {
      points = waypoints.map((w, idx) => {
        const ratio = idx / Math.max(1, waypoints.length - 1);
        return {
          ...w,
          x: Math.round(padX + ratio * (W - padX * 2)),
          y: Math.round(H * 0.56 + Math.sin(ratio * Math.PI) * -42),
        };
      });
    }

    const segs = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const d = Math.hypot(dx, dy) || 1;
      const c = Math.min(32, d * 0.14);
      const cx = Math.round(mx - (dy / d) * c);
      const cy = Math.round(my + (dx / d) * c);
      segs.push(`
        <path d="M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}" fill="none" stroke="rgba(241,102,34,0.22)" stroke-width="10" stroke-linecap="round" />
        <path d="M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}" fill="none" stroke="#f16622" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${tripType !== 'one-way' ? '8 5' : 'none'}" />
      `);
      if (p2.kmFromPrev > 0) {
        const lx = Math.round((p1.x + 2 * cx + p2.x) / 4);
        const ly = Math.round((p1.y + 2 * cy + p2.y) / 4);
        segs.push(`
          <g transform="translate(${lx},${ly})">
            <rect x="-32" y="-11" width="64" height="22" rx="11" fill="#fff" stroke="#fdba8c" stroke-width="1.3"/>
            <text x="0" y="4" text-anchor="middle" font-size="11" font-weight="700" fill="#d95212">${p2.kmFromPrev} km</text>
          </g>
        `);
      }
    }

    const pins = points
      .map((pt) => {
        const shortName = pt.label.length > 22 ? `${pt.label.slice(0, 21)}…` : pt.label;
        const fill = pt.role === 'pickup' ? '#fff' : pt.role === 'dest' ? '#f16622' : '#fff5ef';
        const tf = pt.role === 'dest' ? '#fff' : '#f16622';
        const py = pt.y > H - 75 ? -34 : 24;
        return `
          <g transform="translate(${pt.x},${pt.y})">
            <circle r="16" fill="rgba(241,102,34,0.14)"/>
            <circle r="11" fill="${fill}" stroke="#f16622" stroke-width="3"/>
            <text x="0" y="4" text-anchor="middle" font-size="10.5" font-weight="800" fill="${tf}">${escapeHtml(pt.tag)}</text>
            <g transform="translate(0,${py})">
              <rect x="-74" y="-11" width="148" height="22" rx="7" fill="rgba(255,255,255,0.95)" stroke="#d1d5db"/>
              <text x="0" y="4" text-anchor="middle" font-size="11" font-weight="700" fill="#18181b">${escapeHtml(shortName)}</text>
            </g>
          </g>
        `;
      })
      .join('');

    this.containerEl.innerHTML = `
      <div class="offline-map-wrap">
        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;max-height:360px;">
          <rect width="${W}" height="${H}" fill="#edf2f7"/>
          ${segs.join('')}
          ${pins}
        </svg>
      </div>
    `;
  }
}
