import test from 'node:test';
import assert from 'node:assert/strict';

import { cloneDefaultRateCard } from '../src/defaults.js';
import {
  calculateFreightQuote,
  calculateContainerQuote,
  calculateColdRoomQuote,
  buildWhatsAppSummary,
} from '../src/calculator.js';
import {
  getAllZoneRateRows,
  getZoneStates,
  findZoneRate,
  getZonePriceForVehicle,
} from '../src/zoneRates.js';
import { estimateLocalLegDistance, matchLocalLocation } from '../src/locations.js';

test('calculates standard one-way 3-Ton Lorry quote accurately', () => {
  const rateCard = cloneDefaultRateCard();
  const quote = calculateFreightQuote(
    {
      vehicleId: '3ton', // Base RM 220, 20 free km, RM 3.00/km
      destinationKm: 100,
      stops: [],
      tripType: 'one-way',
      weightKg: 2000,
      pallets: 4,
      serviceTier: 'standard',
      loadersCount: 0,
      waitingHours: 0,
      tailgate: false,
      palletJack: false,
      coldChain: false,
      specialHandling: false,
      tolls: 20,
      includeFuelSurcharge: true, // 8%
      includeSst: true, // 6% on non-toll freight
      discountType: 'percent',
      discountValue: 0,
    },
    rateCard
  );

  // Billable km: 100 - 20 = 80 km * RM 3 = RM 240
  assert.equal(quote.billableOutboundKm, 80);
  assert.equal(quote.amounts.baseRate, 220);
  assert.equal(quote.amounts.outboundDistanceCharge, 240);
  assert.equal(quote.amounts.transportSubtotal, 460);
  // Fuel surcharge: 8% of 460 = 36.80
  assert.equal(quote.amounts.fuelSurcharge, 36.8);
  // Pre-tax subtotal: 460 + 36.80 + 20 = 516.80
  assert.equal(quote.amounts.subtotalAfterDiscount, 516.8);
  // SST: 6% of (516.80 - 20) = 6% of 496.80 = 29.81
  assert.equal(quote.amounts.sstAmount, 29.81);
  assert.equal(quote.amounts.grandTotal, 546.61);
});

test('updates price immediately when price per km setting is changed', () => {
  const rateCard = cloneDefaultRateCard();
  const baseInput = {
    vehicleId: '3ton',
    destinationKm: 120, // 100 billable km
    stops: [],
    tripType: 'one-way',
    weightKg: 1000,
    pallets: 2,
    includeFuelSurcharge: false,
    includeSst: false,
  };

  const before = calculateFreightQuote(baseInput, rateCard);
  assert.equal(before.amounts.grandTotal, 220 + 100 * 3.0);

  // User changes RM/km from 3.00 to 4.50
  const truck = rateCard.vehicles.find((v) => v.id === '3ton');
  truck.perKmRate = 4.5;

  const after = calculateFreightQuote(baseInput, rateCard);
  assert.equal(after.amounts.grandTotal, 220 + 100 * 4.5);
});

test('handles multi-stop trips and round-trip backload discount', () => {
  const rateCard = cloneDefaultRateCard();
  const quote = calculateFreightQuote(
    {
      vehicleId: '5ton', // Base 320, free 20 km, RM 3.80/km
      stops: [
        { location: 'Subang Jaya', type: 'dropoff', legKm: 30 },
        { location: 'Cheras', type: 'dropoff', legKm: 20 },
      ],
      destinationKm: 50, // Total one-way = 100 km
      tripType: 'round-loaded', // 75% return distance
      weightKg: 4000,
      pallets: 8,
      includeFuelSurcharge: false,
      includeSst: false,
    },
    rateCard
  );

  assert.equal(quote.oneWayDistanceKm, 100);
  assert.equal(quote.totalTripKm, 200);
  assert.equal(quote.extraStopsCount, 2);
  assert.equal(quote.amounts.multiStopCharge, 100); // 2 * RM 50
  assert.equal(quote.amounts.outboundDistanceCharge, 80 * 3.8); // 304
  assert.equal(quote.amounts.returnLegCharge, 100 * 3.8 * 0.75); // 285
  assert.ok(quote.amounts.returnSavings > 0);
  assert.equal(quote.amounts.grandTotal, 320 + 304 + 285 + 100);
});

test('detects overload and recommends larger vehicle', () => {
  const rateCard = cloneDefaultRateCard();
  const quote = calculateFreightQuote(
    {
      vehicleId: '1ton', // Max 1000kg, 2 pallets
      destinationKm: 40,
      weightKg: 3500,
      pallets: 7,
      includeFuelSurcharge: false,
      includeSst: false,
    },
    rateCard
  );

  assert.equal(quote.capacity.isOverCapacity, true);
  assert.equal(quote.capacity.excessWeightKg, 2500);
  assert.equal(quote.capacity.excessPallets, 5);
  assert.equal(quote.capacity.recommendedVehicle.id, '5ton');
  assert.ok(quote.amounts.overweightCharge > 0);
  assert.ok(quote.amounts.extraPalletCharge > 0);
});

test('resolves Malaysian pickup & drop-off locations to road distance automatically', () => {
  const kl = matchLocalLocation('KL');
  const jb = matchLocalLocation('jb');
  assert.equal(kl?.name, 'Kuala Lumpur');
  assert.equal(jb?.name, 'Johor Bahru');

  const leg = estimateLocalLegDistance('Kuala Lumpur', 'Johor Bahru');
  assert.equal(leg?.km, 332);
  assert.equal(leg?.source, 'corridor');

  const estimated = estimateLocalLegDistance('Shah Alam', 'Seremban');
  assert.ok(estimated && estimated.km > 50 && estimated.km < 110);

  const sea = estimateLocalLegDistance('Kuala Lumpur', 'Kota Kinabalu');
  assert.equal(sea?.source, 'sea-crossing');
});

test('generates clean WhatsApp quotation text', () => {
  const rateCard = cloneDefaultRateCard();
  const input = {
    pickup: 'Port Klang',
    destination: 'Johor Bahru',
    destinationKm: 352,
    vehicleId: '5ton',
    weightKg: 4200,
    pallets: 8,
    includeFuelSurcharge: true,
    includeSst: true,
    customerName: 'Apex Trading Sdn Bhd',
  };
  const quote = calculateFreightQuote(input, rateCard);
  const msg = buildWhatsAppSummary(input, quote, rateCard.company, 'HRQ-2026-001');
  assert.ok(msg.includes('HRQ-2026-001'));
  assert.ok(msg.includes('Apex Trading Sdn Bhd'));
  assert.ok(msg.includes('TOTAL ESTIMATE: RM'));
});

test('supports custom added charges, rebates, and custom agreed final price override', () => {
  const rateCard = cloneDefaultRateCard();
  const quote = calculateFreightQuote(
    {
      vehicleId: '3ton',
      destinationKm: 100, // base 220 + 80*3 = 460
      weightKg: 1000,
      pallets: 2,
      includeFuelSurcharge: false,
      includeSst: false,
      customItems: [
        { id: 'c1', label: 'Crane Permit Fee', amount: 150 },
        { id: 'c2', label: 'Loyalty Rebate', amount: -60 },
      ],
      customPriceEnabled: true,
      customPriceOverride: 500,
    },
    rateCard
  );

  // Calculated: 460 + 150 - 60 = 550; Override: 500 -> adjustment -50
  assert.equal(quote.amounts.customItemsTotal, 90);
  assert.equal(quote.amounts.calculatedGrandTotal, 550);
  assert.equal(quote.amounts.hasCustomOverride, true);
  assert.equal(quote.amounts.grandTotal, 500);
  assert.equal(quote.amounts.customAdjustment, -50);
});

test('calculates dynamic editable add-on services (flat, stepper, percent) from rateCard.services', () => {
  const rateCard = cloneDefaultRateCard();
  // Add a suggested service & custom service, remove tailgate
  rateCard.services = rateCard.services.filter((s) => s.id !== 'tailgate');
  rateCard.services.push({
    id: 'staircase',
    name: 'Staircase Carry',
    chargeType: 'stepper',
    rate: 35,
    unit: 'floor',
    step: 1,
  });
  rateCard.services.push({
    id: 'weekend_ph',
    name: 'Weekend / PH',
    chargeType: 'percent',
    rate: 20,
  });

  const quote = calculateFreightQuote(
    {
      vehicleId: '3ton',
      destinationKm: 100, // base 220 + 80*3 = 460
      weightKg: 1000,
      pallets: 2,
      includeFuelSurcharge: false,
      includeSst: false,
      serviceValues: {
        manpower: 2,       // 2 * 80 = 160
        staircase: 3,      // 3 * 35 = 105
        weekend_ph: true,  // 20% of 460 = 92
        tailgate: true,    // removed from rateCard.services -> ignored!
      },
    },
    rateCard
  );

  assert.equal(quote.amounts.addonsTotal, 160 + 105 + 92);
  assert.equal(quote.amounts.grandTotal, 460 + 357);
  assert.ok(quote.lineItems.some((i) => i.label === 'Staircase Carry' && i.amount === 105));
  assert.ok(!quote.lineItems.some((i) => i.key === 'svc-tailgate'));
});

test('calculates Container Rental (min 6 months) and Purchase quotes from product price list', () => {
  const rateCard = cloneDefaultRateCard();

  // 20ft Rental (Min 6 mos, per-month: RM 2,800 x 6 = RM 16,800) + Klang Valley Delivery & Pickup RM 5,000
  const rent20 = calculateContainerQuote(
    {
      containerId: '20ft',
      containerDealType: 'rental',
      containerQty: 1,
      rentalMonths: 4, // below min 6 -> clamped to 6 months!
      rentalBillingMode: 'per-month',
      containerTransportMode: 'klang-valley',
      includeSst: false,
    },
    rateCard
  );
  assert.equal(rent20.months, 6);
  assert.equal(rent20.amounts.productCharge, 2800 * 6);
  assert.equal(rent20.amounts.transportBaseCharge, 5000);
  assert.equal(rent20.amounts.grandTotal, 16800 + 5000);

  // 40ft Rental (per 6-month term: RM 4,100) + Klang Valley RM 5,000
  const rent40Term = calculateContainerQuote(
    {
      containerId: '40ft',
      containerDealType: 'rental',
      containerQty: 1,
      rentalMonths: 6,
      rentalBillingMode: 'per-term',
      containerTransportMode: 'klang-valley',
      includeSst: false,
    },
    rateCard
  );
  assert.equal(rent40Term.amounts.productCharge, 4100);
  assert.equal(rent40Term.amounts.grandTotal, 9100);

  // 40ft Purchase (RM 45,000) + Outstation delivery (250 km -> 200 extra km x RM 8.50 = RM 1,700 + RM 5,000 KV base)
  const buy40 = calculateContainerQuote(
    {
      containerId: '40ft',
      containerDealType: 'purchase',
      containerQty: 1,
      containerTransportMode: 'outstation',
      destinationKm: 250,
      includeSst: false,
    },
    rateCard
  );
  assert.equal(buy40.amounts.productCharge, 45000);
  assert.equal(buy40.amounts.transportBaseCharge, 5000);
  assert.equal(buy40.amounts.outstationCharge, 200 * 8.5);
  assert.equal(buy40.amounts.grandTotal, 45000 + 5000 + 1700);

  // Multi-drop container delivery (3 drop points -> 2 extra drops x RM 50 = RM 100)
  const multiDropCont = calculateContainerQuote(
    {
      containerId: '20ft',
      containerDealType: 'rental',
      containerQty: 1,
      rentalMonths: 6,
      rentalBillingMode: 'per-term',
      containerTransportMode: 'klang-valley',
      stops: [
        { location: 'Subang Jaya', legKm: 20 },
        { location: 'Cheras', legKm: 18 },
      ],
      destinationKm: 15,
      includeSst: false,
    },
    rateCard
  );
  assert.equal(multiDropCont.totalTripKm, 53);
  assert.equal(multiDropCont.extraStopsCount, 2);
  assert.equal(multiDropCont.amounts.grandTotal, 2800 + 5000 + 100);
});

test('matches Shah Alam fixed zone rates by postcode, bandar, Langkawi not-covered, and overrides', () => {
  const allRows = getAllZoneRateRows();
  const states = getZoneStates();
  assert.ok(allRows.length > 2000, `Expected >2000 postcodes, got ${allRows.length}`);
  assert.equal(states.length, 13);

  const penawar = findZoneRate('81930');
  assert.equal(penawar?.city, 'BANDAR PENAWAR');
  assert.equal(penawar?.state, 'JOHOR');
  assert.equal(penawar?.price1t, 1400);
  assert.equal(penawar?.price3t, 1600);
  assert.equal(penawar?.price5t, 1800);

  const alorSetar = findZoneRate('05000');
  assert.equal(alorSetar?.state, 'KEDAH');
  assert.equal(alorSetar?.city, 'ALOR SETAR');

  const batuPahat = findZoneRate('Batu Pahat, Johor');
  assert.equal(batuPahat?.city, 'BATU PAHAT');
  assert.equal(batuPahat?.price1t, 1100);

  const langkawi = findZoneRate('07000');
  assert.equal(langkawi?.city, 'LANGKAWI');
  assert.equal(langkawi?.notCovered, true);
  assert.equal(getZonePriceForVehicle(langkawi, '1ton'), null);

  // Custom Owner override takes priority
  const overridden = findZoneRate('81930', [
    { postcode: '81930', city: 'BANDAR PENAWAR', state: 'JOHOR', price1t: 1550, price3t: 1750, price5t: 1950 },
  ]);
  assert.equal(overridden?.price1t, 1550);
  assert.equal(overridden?.isOverride, true);
});

test('calculates Shah Alam fixed zone freight quote with exact Tanpa SST & Dengan SST 6%', () => {
  const rateCard = cloneDefaultRateCard();

  const ayerBaloi = findZoneRate('82100'); // RM 1,100 (1T) -> +6% SST = RM 1,166.00
  const q1 = calculateFreightQuote(
    {
      vehicleId: '1ton',
      zoneRate: ayerBaloi,
      useZoneRate: true,
      includeFuelSurcharge: true, // excluded automatically on all-in fixed zone rate
      includeSst: true,
    },
    rateCard
  );
  assert.equal(q1.isZonePricingActive, true);
  assert.equal(q1.amounts.zonePrice, 1100);
  assert.equal(q1.amounts.fuelSurcharge, 0);
  assert.equal(q1.amounts.sstAmount, 66);
  assert.equal(q1.amounts.grandTotal, 1166);

  const penawar = findZoneRate('81930'); // RM 1,400 (1T) -> +6% SST = RM 1,484.00
  const q2 = calculateFreightQuote(
    {
      vehicleId: '1ton',
      zoneRate: penawar,
      useZoneRate: true,
      includeSst: true,
    },
    rateCard
  );
  assert.equal(q2.amounts.grandTotal, 1484);

  // 10-Ton lorry is not in 1T/3T/5T sheet -> falls back to distance pricing
  const q10 = calculateFreightQuote(
    {
      vehicleId: '10ton',
      destinationKm: 100,
      zoneRate: penawar,
      useZoneRate: true,
      includeFuelSurcharge: false,
      includeSst: false,
    },
    rateCard
  );
  assert.equal(q10.isZonePricingActive, false);
  assert.equal(q10.amounts.baseRate, 520);
});

test('calculates Cold Room Rental storage (min 5 pallets, min 14 days) and warehouse handling services', () => {
  const rateCard = cloneDefaultRateCard();
  assert.equal(rateCard.coldRoomItems.length, 21);

  const quote = calculateColdRoomQuote(
    {
      coldRoomStorageEnabled: true,
      coldRoomPallets: 2, // below min 5 -> clamped to 5
      coldRoomDays: 7,    // below min 14 -> clamped to 14
      coldRoomQuantities: {
        'cr-handling-in-pallet': 5,   // 5 * 25 = 125
        'cr-handling-out-pallet': 5,  // 5 * 25 = 125
        'cr-unload-3-5t': 1,          // 1 * 280 = 280
        'cr-shrink-wrap': 5,          // 5 * 15 = 75
        'cr-pallet-rental': 10,       // 10 * 0.50 = 5
      },
      includeSst: true,
    },
    rateCard
  );

  // Storage: 5 * 14 * RM 8 = RM 560
  // Handling: 125 + 125 + 280 + 75 + 5 = RM 610
  // Subtotal: RM 1,170; SST 6% = RM 70.20; Grand Total = RM 1,240.20
  assert.equal(quote.pallets, 5);
  assert.equal(quote.days, 14);
  assert.equal(quote.amounts.storageCharge, 560);
  assert.equal(quote.amounts.handlingServicesTotal, 610);
  assert.equal(quote.amounts.subtotalAfterDiscount, 1170);
  assert.equal(quote.amounts.sstAmount, 70.2);
  assert.equal(quote.amounts.grandTotal, 1240.2);

  // Handling-only mode (storage disabled)
  const handlingOnly = calculateColdRoomQuote(
    {
      coldRoomStorageEnabled: false,
      coldRoomQuantities: { 'cr-stock-check': 1 }, // RM 350
      includeSst: false,
    },
    rateCard
  );
  assert.equal(handlingOnly.storageEnabled, false);
  assert.equal(handlingOnly.amounts.grandTotal, 350);

  const wa = buildWhatsAppSummary({ customerName: 'FreshMart Sdn Bhd' }, quote, rateCard.company, 'CTE-2026-009');
  assert.ok(wa.includes('Cold Room Rental Quotation'));
  assert.ok(wa.includes('5 pallets × 14 days'));
  assert.ok(wa.includes('RM 1,240.20'));
});
