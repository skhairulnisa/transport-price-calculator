/**
 * Malaysian freight hubs & city distance resolver.
 * Works 100% offline with 55+ major Malaysian cities, ports, and industrial hubs,
 * plus optional online OpenStreetMap Nominatim + OSRM driving-route lookup for custom addresses.
 */

export const MALAYSIA_LOCATIONS = [
  // Klang Valley & Selangor
  { name: 'Kuala Lumpur', state: 'WP Kuala Lumpur', lat: 3.139, lng: 101.6869, aliases: ['kl', 'klcc', 'kuala lumpur hub', 'pusat bandar kl'] },
  { name: 'Port Klang (Northport / Westports)', state: 'Selangor', lat: 3.0007, lng: 101.3928, aliases: ['port klang', 'pelabuhan klang', 'northport', 'westports', 'westport', 'pkfz', 'port klang free zone'] },
  { name: 'Klang', state: 'Selangor', lat: 3.0449, lng: 101.4456, aliases: ['bandar klang', 'meru', 'kapar'] },
  { name: 'Shah Alam', state: 'Selangor', lat: 3.0738, lng: 101.5183, aliases: ['shah alam industrial park', 'shah alam warehouse', 'bukit jelutong', 'seksyen 15', 'hicom'] },
  { name: 'Subang Jaya', state: 'Selangor', lat: 3.0565, lng: 101.5851, aliases: ['subang', 'usj', 'subang jaya warehouse', 'subang hi-tech'] },
  { name: 'Petaling Jaya', state: 'Selangor', lat: 3.1073, lng: 101.6067, aliases: ['pj', 'damansara', 'kelana jaya', 'sungai way'] },
  { name: 'Puchong', state: 'Selangor', lat: 3.0327, lng: 101.6188, aliases: ['bandar puteri puchong', 'puchong utama'] },
  { name: 'Cheras', state: 'Selangor / KL', lat: 3.0972, lng: 101.7376, aliases: ['cheras distribution hub', 'balakong', 'mahkota cheras'] },
  { name: 'Kajang', state: 'Selangor', lat: 2.9935, lng: 101.7874, aliases: ['semenyih', 'sungai chua'] },
  { name: 'Bangi', state: 'Selangor', lat: 2.9441, lng: 101.7662, aliases: ['bandar baru bangi', 'bangi industrial park'] },
  { name: 'Cyberjaya', state: 'Selangor', lat: 2.9213, lng: 101.6559, aliases: ['cyber'] },
  { name: 'Putrajaya', state: 'WP Putrajaya', lat: 2.9264, lng: 101.6964, aliases: ['putra'] },
  { name: 'KLIA / Sepang', state: 'Selangor', lat: 2.7456, lng: 101.7072, aliases: ['klia', 'klia cargo', 'sepang', 'klia2', 'maskargo'] },
  { name: 'Rawang', state: 'Selangor', lat: 3.3213, lng: 101.5767, aliases: ['serendah', 'sungai buloh'] },
  { name: 'Sungai Buloh', state: 'Selangor', lat: 3.2141, lng: 101.5829, aliases: ['sg buloh', 'kepong'] },
  { name: 'Banting', state: 'Selangor', lat: 2.8136, lng: 101.5019, aliases: ['telok panglima garang', 'jenjarom'] },
  { name: 'Kuala Selangor', state: 'Selangor', lat: 3.3401, lng: 101.2498, aliases: ['ijok', 'puncak alam'] },
  { name: 'Tanjong Malim', state: 'Perak / Selangor', lat: 3.6836, lng: 101.521, aliases: ['tanjung malim', 'proton city'] },

  // Negeri Sembilan & Melaka
  { name: 'Nilai', state: 'Negeri Sembilan', lat: 2.8152, lng: 101.7972, aliases: ['nilai 3', 'bandar baru nilai', 'enstek'] },
  { name: 'Seremban', state: 'Negeri Sembilan', lat: 2.7258, lng: 101.9424, aliases: ['senawang', 'sendayan', 'seremban 2'] },
  { name: 'Port Dickson', state: 'Negeri Sembilan', lat: 2.5225, lng: 101.7963, aliases: ['pd'] },
  { name: 'Melaka', state: 'Melaka', lat: 2.1896, lng: 102.2501, aliases: ['malacca', 'ayer keroh', 'cheng', 'batu berendam', 'alor gajah'] },

  // Johor
  { name: 'Muar', state: 'Johor', lat: 2.0442, lng: 102.5689, aliases: ['tangkak', 'pagoh'] },
  { name: 'Batu Pahat', state: 'Johor', lat: 1.8548, lng: 102.9325, aliases: ['bp', 'parit raja', 'yong peng'] },
  { name: 'Segamat', state: 'Johor', lat: 2.5148, lng: 102.8158, aliases: ['labis'] },
  { name: 'Kluang', state: 'Johor', lat: 2.0301, lng: 103.3185, aliases: ['simpang renggam'] },
  { name: 'Senai', state: 'Johor', lat: 1.6006, lng: 103.6419, aliases: ['senai airport', 'kulai', 'senai industrial'] },
  { name: 'Skudai', state: 'Johor', lat: 1.5374, lng: 103.6578, aliases: ['iskandar puteri', 'nusajaya', 'gelang patah'] },
  { name: 'Port of Tanjung Pelepas (PTP)', state: 'Johor', lat: 1.3623, lng: 103.5484, aliases: ['ptp', 'tanjung pelepas', 'pelabuhan tanjung pelepas'] },
  { name: 'Johor Bahru', state: 'Johor', lat: 1.4927, lng: 103.7414, aliases: ['jb', 'jb sentral', 'tebrau', 'larkin', 'tampoi'] },
  { name: 'Pasir Gudang', state: 'Johor', lat: 1.4726, lng: 103.903, aliases: ['johor port', 'pasir gudang port', 'masai', 'pasir gudang, johor bahru'] },
  { name: 'Mersing', state: 'Johor', lat: 2.4312, lng: 103.8405, aliases: ['kota tinggi', 'pengerang'] },

  // Perak & Northern Corridor
  { name: 'Ipoh', state: 'Perak', lat: 4.5975, lng: 101.0901, aliases: ['ipoh logistics centre', 'simpan pulai', 'tasek', 'menglembu', 'batu gajah'] },
  { name: 'Teluk Intan', state: 'Perak', lat: 4.0224, lng: 101.0209, aliases: ['bidor', 'tapah', 'kampar'] },
  { name: 'Lumut / Sitiawan', state: 'Perak', lat: 4.2333, lng: 100.6298, aliases: ['lumut', 'lumut port', 'sitiawan', 'manjung'] },
  { name: 'Taiping', state: 'Perak', lat: 4.8519, lng: 100.7416, aliases: ['kamunting', 'kuala kangsar'] },
  { name: 'Prai / Butterworth (Penang Mainland)', state: 'Penang', lat: 5.3833, lng: 100.3833, aliases: ['prai', 'perai', 'butterworth', 'penang port', 'seberang perai', 'bukit mertajam', 'batu kawan', 'prai industrial estate, penang'] },
  { name: 'George Town / Bayan Lepas (Penang Island)', state: 'Penang', lat: 5.3541, lng: 100.3025, aliases: ['penang', 'pulau pinang', 'george town', 'georgetown', 'bayan lepas', 'penang airport', 'penang ftz'] },
  { name: 'Kulim', state: 'Kedah', lat: 5.3649, lng: 100.5618, aliases: ['kulim hi-tech', 'kulim hi-tech park'] },
  { name: 'Sungai Petani', state: 'Kedah', lat: 5.647, lng: 100.4877, aliases: ['sg petani', 'sp'] },
  { name: 'Alor Setar', state: 'Kedah', lat: 6.1248, lng: 100.3678, aliases: ['jitra', 'kedah'] },
  { name: 'Bukit Kayu Hitam', state: 'Kedah', lat: 6.5169, lng: 100.4184, aliases: ['bkh', 'changlun', 'padang besar'] },
  { name: 'Kangar', state: 'Perlis', lat: 6.4414, lng: 100.1986, aliases: ['perlis', 'arau', 'kuala perlis'] },

  // East Coast (Pahang, Terengganu, Kelantan)
  { name: 'Bentong', state: 'Pahang', lat: 3.5223, lng: 101.9086, aliases: ['karak', 'genting', 'raub'] },
  { name: 'Temerloh', state: 'Pahang', lat: 3.4506, lng: 102.4176, aliases: ['mentakab', 'maran'] },
  { name: 'Kuantan', state: 'Pahang', lat: 3.8077, lng: 103.326, aliases: ['kuantan port', 'gebeng', 'indera mahkota', 'pekan'] },
  { name: 'Kemaman', state: 'Terengganu', lat: 4.2333, lng: 103.4167, aliases: ['chukai', 'kerteh', 'kemaman supply base'] },
  { name: 'Kuala Terengganu', state: 'Terengganu', lat: 5.3117, lng: 103.1324, aliases: ['kt', 'dungun', 'gong badak'] },
  { name: 'Kota Bharu', state: 'Kelantan', lat: 6.1254, lng: 102.2381, aliases: ['kb', 'pengkalan chepa', 'pasir mas', 'rantau panjang'] },

  // East Malaysia (Sabah & Sarawak)
  { name: 'Kuching', state: 'Sarawak', lat: 1.5533, lng: 110.3592, aliases: ['kuching port', 'pending', 'sama jaya', 'kota samarahan'] },
  { name: 'Sibu', state: 'Sarawak', lat: 2.2873, lng: 111.8305, aliases: ['rajang port'] },
  { name: 'Bintulu', state: 'Sarawak', lat: 3.1713, lng: 113.0419, aliases: ['bintulu port', 'samalaju'] },
  { name: 'Miri', state: 'Sarawak', lat: 4.3995, lng: 113.9914, aliases: ['lutong'] },
  { name: 'Kota Kinabalu', state: 'Sabah', lat: 5.9804, lng: 116.0735, aliases: ['kk', 'sepanggar', 'kkip', 'penampang'] },
  { name: 'Sandakan', state: 'Sabah', lat: 5.8402, lng: 118.1179, aliases: ['sandakan port'] },
  { name: 'Tawau', state: 'Sabah', lat: 4.2448, lng: 117.8912, aliases: ['lahad datu'] },
];

// Known major highway distances (km) & rough Class 2/3 lorry toll estimates (RM)
const CORRIDOR_OVERRIDES = {
  'kuala lumpur|johor bahru': { km: 332, toll: 82 },
  'kuala lumpur|pasir gudang': { km: 345, toll: 86 },
  'kuala lumpur|george town / bayan lepas (penang island)': { km: 355, toll: 90 },
  'kuala lumpur|prai / butterworth (penang mainland)': { km: 348, toll: 84 },
  'kuala lumpur|ipoh': { km: 205, toll: 48 },
  'kuala lumpur|melaka': { km: 147, toll: 35 },
  'kuala lumpur|seremban': { km: 66, toll: 16 },
  'kuala lumpur|kuantan': { km: 252, toll: 52 },
  'kuala lumpur|kota bharu': { km: 440, toll: 42 },
  'kuala lumpur|kuala terengganu': { km: 448, toll: 78 },
  'kuala lumpur|alor setar': { km: 435, toll: 104 },
  'port klang (northport / westports)|shah alam': { km: 28, toll: 12 },
  'port klang (northport / westports)|kuala lumpur': { km: 46, toll: 16 },
  'port klang (northport / westports)|johor bahru': { km: 352, toll: 88 },
  'port klang (northport / westports)|prai / butterworth (penang mainland)': { km: 368, toll: 92 },
  'shah alam|prai / butterworth (penang mainland)': { km: 355, toll: 92 },
  'shah alam|george town / bayan lepas (penang island)': { km: 365, toll: 96 },
  'shah alam|johor bahru': { km: 338, toll: 85 },
  'shah alam|ipoh': { km: 210, toll: 50 },
  'shah alam|klia / sepang': { km: 48, toll: 14 },
  'port klang (northport / westports)|klia / sepang': { km: 62, toll: 18 },
};

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[(),./\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find the best matching location from the local Malaysian hubs database.
 */
export function matchLocalLocation(query) {
  const q = normalizeText(query);
  if (!q || q.length < 2) return null;

  // 1. Exact name or alias match
  for (const loc of MALAYSIA_LOCATIONS) {
    if (normalizeText(loc.name) === q) return loc;
    if (loc.aliases.some((a) => normalizeText(a) === q)) return loc;
  }

  // 2. Prefix or substring match (prefer longer/specific alias hits)
  let best = null;
  let bestScore = 0;

  for (const loc of MALAYSIA_LOCATIONS) {
    const normName = normalizeText(loc.name);
    if (normName.startsWith(q) || q.includes(normName)) {
      const score = 100 + Math.min(normName.length, q.length);
      if (score > bestScore) {
        best = loc;
        bestScore = score;
      }
    }
    for (const alias of loc.aliases) {
      const normAlias = normalizeText(alias);
      if (normAlias.length >= 2 && (normAlias === q || q.includes(normAlias) || normAlias.startsWith(q))) {
        const score = (q.includes(normAlias) ? 90 : 75) + normAlias.length;
        if (score > bestScore) {
          best = loc;
          bestScore = score;
        }
      }
    }
    if (normName.includes(q)) {
      const score = 70 + q.length;
      if (score > bestScore) {
        best = loc;
        bestScore = score;
      }
    }
  }

  return best;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isEastMalaysia(loc) {
  return loc.lng > 108;
}

/**
 * Estimate driving distance (km) and rough highway toll (RM) between two local hub matches.
 */
export function estimateLocalLegDistance(fromQuery, toQuery) {
  const from = matchLocalLocation(fromQuery);
  const to = matchLocalLocation(toQuery);
  if (!from || !to) return null;

  if (from.name === to.name) {
    return {
      km: 10,
      toll: 0,
      fromName: from.name,
      toName: to.name,
      source: 'local',
      note: 'Same-area local haulage estimate (10 km)',
    };
  }

  // Check if crossing South China Sea (Peninsular <-> Sabah/Sarawak)
  if (isEastMalaysia(from) !== isEastMalaysia(to)) {
    return {
      km: null,
      toll: 0,
      fromName: from.name,
      toName: to.name,
      source: 'sea-crossing',
      note: 'Sea freight required between Peninsular Malaysia and Sabah/Sarawak — enter overland km manually.',
    };
  }

  const keyA = `${from.name.toLowerCase()}|${to.name.toLowerCase()}`;
  const keyB = `${to.name.toLowerCase()}|${from.name.toLowerCase()}`;
  const override = CORRIDOR_OVERRIDES[keyA] || CORRIDOR_OVERRIDES[keyB];
  if (override) {
    return {
      km: override.km,
      toll: override.toll,
      fromName: from.name,
      toName: to.name,
      source: 'corridor',
      note: `Highway corridor: ${from.name} → ${to.name}`,
    };
  }

  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  // Road winding factor: ~1.28 for shorter urban/intercity, ~1.24 for long expressways
  const factor = straightKm < 40 ? 1.32 : straightKm < 150 ? 1.27 : 1.24;
  const roadKm = Math.max(5, Math.round(straightKm * factor));
  // Rough Class 2/3 lorry highway toll estimate (~RM 0.22/km for intercity > 25km in Peninsular)
  const estToll = !isEastMalaysia(from) && roadKm >= 25 ? Math.round((roadKm * 0.22) / 2) * 2 : 0;

  return {
    km: roadKm,
    toll: estToll,
    fromName: from.name,
    toName: to.name,
    source: 'local',
    note: `Estimated road distance: ${from.name} → ${to.name}`,
  };
}

/**
 * Optional online lookup via OpenStreetMap Nominatim + OSRM for custom addresses not in local list.
 */
export async function lookupOnlineDrivingDistance(fromText, toText) {
  const geocode = async (query) => {
    const local = matchLocalLocation(query);
    if (local) return { lat: local.lat, lng: local.lng, name: local.name };

    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=my&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('Geocoding unavailable');
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    return {
      lat: Number(data[0].lat),
      lng: Number(data[0].lon),
      name: data[0].display_name.split(',')[0],
    };
  };

  const [origin, dest] = await Promise.all([geocode(fromText), geocode(toText)]);
  if (!origin || !dest) return null;

  try {
    const routeUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=false`;
    const rRes = await fetch(routeUrl);
    if (rRes.ok) {
      const rData = await rRes.json();
      const meters = rData?.routes?.[0]?.distance;
      if (Number.isFinite(meters) && meters > 0) {
        const km = Math.max(1, Math.round(meters / 1000));
        return {
          km,
          toll: km >= 25 ? Math.round((km * 0.22) / 2) * 2 : 0,
          fromName: origin.name,
          toName: dest.name,
          source: 'online',
          note: `Live driving route: ${origin.name} → ${dest.name}`,
        };
      }
    }
  } catch {
    // Fall back to road-adjusted Haversine from geocoded coordinates
  }

  const straightKm = haversineKm(origin.lat, origin.lng, dest.lat, dest.lng);
  const km = Math.max(5, Math.round(straightKm * 1.26));
  return {
    km,
    toll: km >= 25 ? Math.round((km * 0.22) / 2) * 2 : 0,
    fromName: origin.name,
    toName: dest.name,
    source: 'online',
    note: `Estimated road distance: ${origin.name} → ${dest.name}`,
  };
}
