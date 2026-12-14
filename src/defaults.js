export const DEFAULT_COMPANY = {
  name: 'ColdTruck Express',
  phone: '+60 12-345 6789',
  email: 'quotes@coldtruckexpress.my',
  regNo: '202601012345',
  quotePrefix: 'CTE',
};

// Lorry-only fleet lineup (MYR & km)
export const DEFAULT_VEHICLES = [
  {
    id: '1ton',
    name: '1-Ton Lorry (10 ft)',
    shortName: '1-Ton (10ft)',
    dimensions: '3.0 × 1.6 × 1.6 m',
    subtitle: 'Compact box / canvas lorry',
    maxWeightKg: 1000,
    maxPallets: 2,
    maxCbm: 7.5,
    baseRate: 120,
    includedKm: 15,
    perKmRate: 2.2,
    overweightPer100Kg: 15,
    extraPalletFee: 45,
    iconType: 'lorry-1t',
  },
  {
    id: '3ton',
    name: '3-Ton Lorry (14 ft)',
    shortName: '3-Ton (14ft)',
    dimensions: '4.3 × 2.1 × 2.1 m',
    subtitle: 'Bonded box / curtain sider',
    maxWeightKg: 3000,
    maxPallets: 6,
    maxCbm: 18,
    baseRate: 220,
    includedKm: 20,
    perKmRate: 3.0,
    overweightPer100Kg: 18,
    extraPalletFee: 55,
    iconType: 'lorry-3t',
  },
  {
    id: '5ton',
    name: '5-Ton Lorry (17 ft)',
    shortName: '5-Ton (17ft)',
    dimensions: '5.2 × 2.2 × 2.2 m',
    subtitle: 'Heavy pallet / commercial lorry',
    maxWeightKg: 5000,
    maxPallets: 10,
    maxCbm: 26,
    baseRate: 320,
    includedKm: 20,
    perKmRate: 3.8,
    overweightPer100Kg: 20,
    extraPalletFee: 65,
    iconType: 'lorry-5t',
  },
  {
    id: '10ton',
    name: '10-Ton Lorry (24 ft)',
    shortName: '10-Ton (24ft)',
    dimensions: '7.3 × 2.4 × 2.4 m',
    subtitle: 'Long-haul rigid cargo lorry',
    maxWeightKg: 10000,
    maxPallets: 14,
    maxCbm: 42,
    baseRate: 520,
    includedKm: 25,
    perKmRate: 5.0,
    overweightPer100Kg: 25,
    extraPalletFee: 75,
    iconType: 'lorry-10t',
  },
];

export const DEFAULT_PRICING_RULES = {
  extraStopFee: 50,
  returnEmptyPercent: 50,
  returnLoadedPercent: 75,
  expressSurchargePercent: 25,
  urgentNightSurchargePercent: 40,
  fuelSurchargePercent: 8,
  sstPercent: 6,
  loaderFeePerPerson: 80,
  waitingFeePerHour: 45,
  tailgateFee: 90,
  palletJackFee: 60,
  coldChainPercent: 20,
  specialHandlingFee: 120,
};

export const DEFAULT_SERVICES = [
  {
    id: 'manpower',
    name: 'Manpower / Extra Helpers',
    description: 'Loading & unloading workers',
    chargeType: 'stepper',
    rate: 80,
    unit: 'helper',
    step: 1,
    highlight: true,
  },
  {
    id: 'tailgate',
    name: 'Tailgate / Hydraulic Lift',
    description: 'Heavy pallet liftgate',
    chargeType: 'flat',
    rate: 90,
    unit: '',
    step: 1,
  },
  {
    id: 'pallet_jack',
    name: 'Pallet Jack / Trolley Assist',
    description: 'Handling equipment',
    chargeType: 'flat',
    rate: 60,
    unit: '',
    step: 1,
  },
  {
    id: 'cold_chain',
    name: 'Cold Chain / Chiller Lorry',
    description: 'Temperature controlled',
    chargeType: 'percent',
    rate: 20,
    unit: '',
    step: 1,
  },
  {
    id: 'special_handling',
    name: 'Fragile / Bonded Handling',
    description: 'Strapping & extra care',
    chargeType: 'flat',
    rate: 120,
    unit: '',
    step: 1,
  },
  {
    id: 'waiting',
    name: 'Waiting / Detention Time',
    description: 'Extra dock waiting',
    chargeType: 'stepper',
    rate: 45,
    unit: 'hr',
    step: 0.5,
  },
];

export const SUGGESTED_SERVICES = [
  {
    id: 'staircase',
    name: 'Staircase Carry (Per Floor)',
    description: 'Manual carry up/down stairs',
    chargeType: 'stepper',
    rate: 35,
    unit: 'floor',
    step: 1,
  },
  {
    id: 'shrink_wrap',
    name: 'Shrink Wrap / Protective Film',
    description: 'Stretch film & cargo blanket wrap',
    chargeType: 'flat',
    rate: 45,
    unit: '',
    step: 1,
  },
  {
    id: 'weekend_ph',
    name: 'Weekend / Public Holiday',
    description: 'Sunday & public holiday dispatch',
    chargeType: 'percent',
    rate: 20,
    unit: '',
    step: 1,
  },
  {
    id: 'crane_hiab',
    name: 'Crane / Hiab Lifting',
    description: 'Heavy machinery lifting assist',
    chargeType: 'flat',
    rate: 350,
    unit: '',
    step: 1,
  },
  {
    id: 'port_permit',
    name: 'Port / Warehouse Entry Pass',
    description: 'Gate pass & permit clearance',
    chargeType: 'flat',
    rate: 50,
    unit: '',
    step: 1,
  },
  {
    id: 'forklift',
    name: 'Forklift Standby',
    description: 'On-site forklift loading/unloading',
    chargeType: 'flat',
    rate: 180,
    unit: '',
    step: 1,
  },
  {
    id: 'pallet_wrap',
    name: 'Pallet Wrapping (Per Pallet)',
    description: 'Wrap & strap per pallet',
    chargeType: 'stepper',
    rate: 15,
    unit: 'pallet',
    step: 1,
  },
  {
    id: 'goods_insurance',
    name: 'Transit Cargo Insurance',
    description: 'Goods coverage surcharge',
    chargeType: 'percent',
    rate: 2,
    unit: '',
    step: 1,
  },
  {
    id: 'midnight_delivery',
    name: 'Midnight / After-Hours (10pm–6am)',
    description: 'Late-night delivery fee',
    chargeType: 'flat',
    rate: 150,
    unit: '',
    step: 1,
  },
];

export const ROUTE_PRESETS = [
  {
    label: 'Port Klang → Shah Alam',
    pickup: 'Port Klang (Northport / Westports)',
    destination: 'Shah Alam',
    distanceKm: 28,
    tolls: 12,
  },
  {
    label: 'KL → Ipoh',
    pickup: 'Kuala Lumpur',
    destination: 'Ipoh',
    distanceKm: 205,
    tolls: 48,
  },
  {
    label: 'KL → Johor Bahru',
    pickup: 'Kuala Lumpur',
    destination: 'Johor Bahru',
    distanceKm: 332,
    tolls: 82,
  },
  {
    label: 'Shah Alam → Penang',
    pickup: 'Shah Alam',
    destination: 'Prai / Butterworth (Penang Mainland)',
    distanceKm: 355,
    tolls: 92,
  },
  {
    label: '3-Stop Klang Valley',
    pickup: 'Port Klang (Northport / Westports)',
    stops: [
      { id: 'preset-1', location: 'Subang Jaya', type: 'dropoff', legKm: 32 },
      { id: 'preset-2', location: 'Cheras', type: 'dropoff', legKm: 24 },
    ],
    destination: 'Bangi',
    distanceKm: 22,
    tolls: 26,
  },
];

export const DEFAULT_CONTAINERS = [
  {
    id: '20ft',
    name: '20ft Container',
    shortName: '20ft',
    dimensions: '6.06 × 2.44 × 2.59 m',
    rentalPrice: 2800,
    purchasePrice: 28000,
    kvTransportFee: 5000,
  },
  {
    id: '40ft',
    name: '40ft Container',
    shortName: '40ft',
    dimensions: '12.19 × 2.44 × 2.59 m',
    rentalPrice: 4100,
    purchasePrice: 45000,
    kvTransportFee: 5000,
  },
];

export const DEFAULT_CONTAINER_RULES = {
  minRentalMonths: 6,
  rentalBillingMode: 'per-month', // 'per-month' | 'per-term' (per 6-month term)
  kvTransportFee: 5000,           // Klang Valley Delivery & Pickup
  kvIncludedKm: 50,               // Radius treated as Klang Valley before outstation km applies
  outstationPerKmRate: 8.5,       // Extra RM/km beyond Klang Valley radius
};

export const DEFAULT_COLD_ROOM_ITEMS = [
  {
    id: 'cr-storage-frozen',
    code: '1',
    name: 'Storage Charges (Frozen) per day',
    unit: 'Pallet*Day',
    price: 8,
    isStorage: true,
    minQty: 5,
    minDays: 14,
    note: 'Min 5 Pallets, min 14 days · Pallet dimension: 1.2m × 1.0m × 1.5m (Weight max 1,000 kg)',
  },
  {
    id: 'cr-handling-in-pallet',
    code: '2',
    name: 'Handling In Charges per Pallet',
    unit: 'Pallet',
    price: 25,
    note: '',
  },
  {
    id: 'cr-handling-out-pallet',
    code: '3',
    name: 'Handling Out Charges per Pallet',
    unit: 'Pallet',
    price: 25,
    note: '',
  },
  {
    id: 'cr-handling-in-carton',
    code: '4',
    name: 'Handling In Charges per Carton',
    unit: 'Carton',
    price: 1,
    note: '',
  },
  {
    id: 'cr-handling-out-carton',
    code: '5',
    name: 'Handling Out Charges per Carton',
    unit: 'Carton',
    price: 1,
    note: '',
  },
  {
    id: 'cr-stuffing-pal-20',
    code: '6',
    name: 'Container Stuffing & Unstuffing (Palletized) — 20ft / 10 Tonne',
    unit: '20ft',
    price: 350,
    note: '',
  },
  {
    id: 'cr-stuffing-pal-40',
    code: '7',
    name: 'Container Stuffing & Unstuffing (Palletized) — 40ft',
    unit: '40ft',
    price: 400,
    note: '',
  },
  {
    id: 'cr-stuffing-nonpal-20',
    code: '8',
    name: 'Container Stuffing & Unstuffing (Non-Palletized) — 20ft / 10 Tonne',
    unit: '20ft',
    price: 450,
    note: '',
  },
  {
    id: 'cr-stuffing-nonpal-40',
    code: '9',
    name: 'Container Stuffing & Unstuffing (Non-Palletized) — 40ft',
    unit: '40ft',
    price: 500,
    note: '',
  },
  {
    id: 'cr-unload-1t',
    code: '10',
    name: 'Truck Unloading (1 Tonne & Below)',
    unit: 'truck',
    price: 200,
    note: '',
  },
  {
    id: 'cr-unload-3-5t',
    code: '11',
    name: 'Truck Unloading (3 or 5 Tonne)',
    unit: 'truck',
    price: 280,
    note: '',
  },
  {
    id: 'cr-unload-10t',
    code: '12a',
    name: 'Truck Unloading (10 Tonne)',
    unit: 'truck',
    price: 350,
    note: '',
  },
  {
    id: 'cr-plugin-20',
    code: '12b',
    name: 'Container Plug-In Charges 20ft (per 12 hours)',
    unit: '20ft (12 hrs)',
    price: 200,
    note: '',
  },
  {
    id: 'cr-plugin-40',
    code: '13',
    name: 'Container Plug-In Charges 40ft (per 12 hours)',
    unit: '40ft (12 hrs)',
    price: 250,
    note: '',
  },
  {
    id: 'cr-shrink-wrap',
    code: '14',
    name: 'Shrink Wrap Charges (if applicable)',
    unit: 'Pallet',
    price: 15,
    note: '',
  },
  {
    id: 'cr-repallet',
    code: '15',
    name: 'Repalletization (if required)',
    unit: 'Pallet',
    price: 40,
    note: '',
  },
  {
    id: 'cr-vas-man-hr',
    code: '16',
    name: 'Additional Value Added Service Task (if required)',
    unit: 'Per Man Per Hour',
    price: 25,
    note: '',
  },
  {
    id: 'cr-ot-peak',
    code: '17',
    name: 'Staff Overtime (Mon–Fri after 5:30 PM / Sat after 1:00 PM) — Per 2 Man',
    unit: '4-hr block',
    price: 250,
    note: 'Minimum 4 hours per 2 staff',
  },
  {
    id: 'cr-ot-std',
    code: '18',
    name: 'Staff Overtime (Standard / Off-Peak) — Per 2 Man',
    unit: '4-hr block',
    price: 200,
    note: 'Minimum 4 hours per 2 staff',
  },
  {
    id: 'cr-pallet-rental',
    code: '19',
    name: 'Pallet Rental (if required)',
    unit: 'Pallet',
    price: 0.5,
    note: '',
  },
  {
    id: 'cr-stock-check',
    code: '20',
    name: 'Stock Check (per 2 hours)',
    unit: 'per time',
    price: 350,
    note: '',
  },
];

export function cloneDefaultRateCard() {
  return {
    company: { ...DEFAULT_COMPANY },
    vehicles: DEFAULT_VEHICLES.map((v) => ({ ...v })),
    rules: { ...DEFAULT_PRICING_RULES },
    services: DEFAULT_SERVICES.map((s) => ({ ...s })),
    containers: DEFAULT_CONTAINERS.map((c) => ({ ...c })),
    containerRules: { ...DEFAULT_CONTAINER_RULES },
    coldRoomItems: DEFAULT_COLD_ROOM_ITEMS.map((item) => ({ ...item })),
    zoneOverrides: [],
  };
}

export function getVehicleSvg(iconType) {
  switch (iconType) {
    case 'lorry-1t':
      return `<svg viewBox="0 0 72 40" fill="none" aria-hidden="true">
        <rect x="8" y="11" width="34" height="19" rx="3" stroke="currentColor" stroke-width="2.2" fill="currentColor" fill-opacity="0.09"/>
        <path d="M42 16H54L60 22.5V30H42V16Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="currentColor" fill-opacity="0.16"/>
        <path d="M46 19.5H53L56.5 23H46V19.5Z" fill="currentColor" fill-opacity="0.35"/>
        <circle cx="19" cy="31" r="4.3" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
        <circle cx="52" cy="31" r="4.3" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
      </svg>`;
    case 'lorry-3t':
      return `<svg viewBox="0 0 72 40" fill="none" aria-hidden="true">
        <rect x="5" y="9" width="40" height="21" rx="3" stroke="currentColor" stroke-width="2.2" fill="currentColor" fill-opacity="0.1"/>
        <line x1="18" y1="9" x2="18" y2="30" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.32"/>
        <line x1="31" y1="9" x2="31" y2="30" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.32"/>
        <path d="M45 15H57L63 22V30H45V15Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="currentColor" fill-opacity="0.17"/>
        <path d="M49 18.5H56L59.5 22.5H49V18.5Z" fill="currentColor" fill-opacity="0.35"/>
        <circle cx="17" cy="31" r="4.3" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
        <circle cx="55" cy="31" r="4.3" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
      </svg>`;
    case 'lorry-5t':
      return `<svg viewBox="0 0 72 40" fill="none" aria-hidden="true">
        <rect x="3" y="7" width="44" height="23" rx="3" stroke="currentColor" stroke-width="2.2" fill="currentColor" fill-opacity="0.11"/>
        <line x1="14" y1="7" x2="14" y2="30" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.3"/>
        <line x1="25" y1="7" x2="25" y2="30" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.3"/>
        <line x1="36" y1="7" x2="36" y2="30" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.3"/>
        <path d="M47 14H59L66 21.5V30H47V14Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="currentColor" fill-opacity="0.18"/>
        <circle cx="14" cy="31" r="4.1" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
        <circle cx="25" cy="31" r="4.1" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
        <circle cx="57" cy="31" r="4.1" fill="#fff" stroke="currentColor" stroke-width="2.3"/>
      </svg>`;
    case 'lorry-10t':
    default:
      return `<svg viewBox="0 0 72 40" fill="none" aria-hidden="true">
        <rect x="2" y="5" width="48" height="25" rx="2.5" stroke="currentColor" stroke-width="2.2" fill="currentColor" fill-opacity="0.12"/>
        <path d="M10 12H42M10 18H42M10 24H42" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.32"/>
        <path d="M50 13H61L68 21V30H50V13Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="currentColor" fill-opacity="0.19"/>
        <circle cx="12" cy="31" r="4" fill="#fff" stroke="currentColor" stroke-width="2.2"/>
        <circle cx="22" cy="31" r="4" fill="#fff" stroke="currentColor" stroke-width="2.2"/>
        <circle cx="32" cy="31" r="4" fill="#fff" stroke="currentColor" stroke-width="2.2"/>
        <circle cx="59" cy="31" r="4" fill="#fff" stroke="currentColor" stroke-width="2.2"/>
      </svg>`;
  }
}
