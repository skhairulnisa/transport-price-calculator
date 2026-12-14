/**
 * Pure freight pricing calculation engine for MYR & KM logistics.
 */

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatRM(value) {
  const num = roundMoney(value);
  return `RM ${num.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function sanitizePositive(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

/**
 * Recommends the smallest vehicle in the rate card that fits weight and pallets.
 */
export function findRecommendedVehicle(vehicles, weightKg, pallets) {
  if (!Array.isArray(vehicles) || vehicles.length === 0) return null;
  const sorted = [...vehicles].sort((a, b) => a.baseRate - b.baseRate);
  return (
    sorted.find(
      (v) =>
        weightKg <= sanitizePositive(v.maxWeightKg) &&
        pallets <= sanitizePositive(v.maxPallets)
    ) || null
  );
}

/**
 * Calculate total freight price & itemized breakdown.
 */
export function calculateFreightQuote(input, rateCard) {
  const vehicles = rateCard?.vehicles || [];
  const rules = rateCard?.rules || {};
  const vehicle =
    vehicles.find((v) => v.id === input.vehicleId) || vehicles[0];

  if (!vehicle) {
    throw new Error('No vehicles configured in rate card.');
  }

  // 1. Distance & Multi-stop
  const intermediateStops = Array.isArray(input.stops) ? input.stops : [];
  const extraStopsCount = intermediateStops.length;
  const stopsLegKm = intermediateStops.reduce(
    (sum, stop) => sum + sanitizePositive(stop.legKm),
    0
  );
  const finalLegKm = sanitizePositive(input.destinationKm);
  const oneWayDistanceKm = roundMoney(stopsLegKm + finalLegKm);

  const includedKm = sanitizePositive(vehicle.includedKm);
  const billableOutboundKm = Math.max(0, roundMoney(oneWayDistanceKm - includedKm));

  const baseRate = roundMoney(sanitizePositive(vehicle.baseRate));
  const perKmRate = sanitizePositive(vehicle.perKmRate);

  // Check if official Shah Alam fixed zone rate applies
  const zoneRate = input.zoneRate || null;
  let zonePrice = null;
  if (input.useZoneRate && zoneRate && !zoneRate.notCovered) {
    if (vehicle.id === '1ton' && Number.isFinite(zoneRate.price1t)) {
      zonePrice = roundMoney(zoneRate.price1t);
    } else if (vehicle.id === '3ton' && Number.isFinite(zoneRate.price3t)) {
      zonePrice = roundMoney(zoneRate.price3t);
    } else if (vehicle.id === '5ton' && Number.isFinite(zoneRate.price5t)) {
      zonePrice = roundMoney(zoneRate.price5t);
    }
  }
  const isZonePricingActive = zonePrice !== null && zonePrice > 0;

  const outboundDistanceCharge = isZonePricingActive
    ? 0
    : roundMoney(billableOutboundKm * perKmRate);

  // 2. Round-trip return leg (in Fixed Zone Rate mode, Shah Alam round-trip is already included!)
  const tripType = isZonePricingActive ? 'zone-round-trip' : input.tripType || 'one-way';
  let returnLegCharge = 0;
  let returnFullEquiv = 0;
  let returnSavings = 0;
  let totalTripKm = oneWayDistanceKm;
  let returnPercentApplied = 0;

  if (!isZonePricingActive && (tripType === 'round-empty' || tripType === 'round-loaded')) {
    totalTripKm = roundMoney(oneWayDistanceKm * 2);
    returnPercentApplied =
      tripType === 'round-loaded'
        ? sanitizePositive(rules.returnLoadedPercent ?? 75)
        : sanitizePositive(rules.returnEmptyPercent ?? 50);

    // Full return distance charge (without charging a second base truck fee)
    returnFullEquiv = roundMoney(oneWayDistanceKm * perKmRate);
    returnLegCharge = roundMoney(returnFullEquiv * (returnPercentApplied / 100));
    returnSavings = roundMoney(Math.max(0, baseRate + returnFullEquiv - returnLegCharge));
  }

  // 3. Multi-stop drop fee
  const extraStopFeeUnit = sanitizePositive(rules.extraStopFee ?? 50);
  const multiStopCharge = roundMoney(extraStopsCount * extraStopFeeUnit);

  // 4. Cargo load & capacity checks
  const weightKg = sanitizePositive(input.weightKg);
  const pallets = Math.floor(sanitizePositive(input.pallets));
  const cbm = sanitizePositive(input.cbm);

  const maxWeightKg = sanitizePositive(vehicle.maxWeightKg) || 1;
  const maxPallets = sanitizePositive(vehicle.maxPallets) || 1;
  const maxCbm = sanitizePositive(vehicle.maxCbm) || 1;

  const weightUtilPct = Math.round((weightKg / maxWeightKg) * 100);
  const palletUtilPct = Math.round((pallets / maxPallets) * 100);
  const cbmUtilPct = Math.round((cbm / maxCbm) * 100);

  const excessWeightKg = Math.max(0, weightKg - maxWeightKg);
  const excessPallets = Math.max(0, pallets - maxPallets);

  const overweightBlocks = excessWeightKg > 0 ? Math.ceil(excessWeightKg / 100) : 0;
  const overweightCharge = roundMoney(
    overweightBlocks * sanitizePositive(vehicle.overweightPer100Kg)
  );
  const extraPalletCharge = roundMoney(
    excessPallets * sanitizePositive(vehicle.extraPalletFee)
  );

  const isOverCapacity = excessWeightKg > 0 || excessPallets > 0;
  const recommendedVehicle = isOverCapacity
    ? findRecommendedVehicle(vehicles, weightKg, pallets)
    : null;

  // Core transport base (subject to urgency & cold chain percentages)
  const transportSubtotal = isZonePricingActive
    ? roundMoney(zonePrice + multiStopCharge)
    : roundMoney(
        baseRate + outboundDistanceCharge + returnLegCharge + multiStopCharge
      );

  // 5. Service level surcharge
  const serviceTier = input.serviceTier || 'standard'; // 'standard' | 'express' | 'urgent-night'
  let serviceSurchargePercent = 0;
  let serviceTierLabel = 'Standard Delivery';
  if (serviceTier === 'express') {
    serviceSurchargePercent = sanitizePositive(rules.expressSurchargePercent ?? 25);
    serviceTierLabel = 'Express / Same-Day';
  } else if (serviceTier === 'urgent-night') {
    serviceSurchargePercent = sanitizePositive(rules.urgentNightSurchargePercent ?? 40);
    serviceTierLabel = 'Dedicated Direct / Night Urgent';
  }
  const serviceSurcharge = roundMoney(
    transportSubtotal * (serviceSurchargePercent / 100)
  );

  // 6. Dynamic Additional Services & Add-Ons (supports both dynamic rateCard.services & legacy fields)
  const servicesCatalog = Array.isArray(rateCard?.services) ? rateCard.services : null;
  const hasServiceValues = input.serviceValues && typeof input.serviceValues === 'object';
  const dynamicAddonItems = [];
  let addonsTotal = 0;

  let loadersCharge = 0;
  let waitingCharge = 0;
  let tailgateCharge = 0;
  let palletJackCharge = 0;
  let coldChainCharge = 0;
  let specialHandlingCharge = 0;

  if (servicesCatalog && hasServiceValues) {
    servicesCatalog.forEach((svc) => {
      const val = input.serviceValues[svc.id];
      const rate = sanitizePositive(svc.rate);
      if (svc.chargeType === 'stepper') {
        const qty = sanitizePositive(val);
        if (qty > 0 && rate > 0) {
          const amount = roundMoney(qty * rate);
          addonsTotal = roundMoney(addonsTotal + amount);
          const unitLabel = svc.unit ? svc.unit : 'unit';
          const plural = qty !== 1 && !unitLabel.endsWith('s') ? 's' : '';
          dynamicAddonItems.push({
            key: `svc-${svc.id}`,
            label: svc.name || 'Add-On Service',
            detail: `${qty} ${unitLabel}${plural} × ${formatRM(rate)}/${unitLabel}`,
            amount,
          });
          if (svc.id === 'manpower') loadersCharge = amount;
          if (svc.id === 'waiting') waitingCharge = amount;
        }
      } else if (svc.chargeType === 'percent') {
        if (Boolean(val) && rate > 0) {
          const amount = roundMoney(transportSubtotal * (rate / 100));
          addonsTotal = roundMoney(addonsTotal + amount);
          dynamicAddonItems.push({
            key: `svc-${svc.id}`,
            label: svc.name || 'Add-On Surcharge',
            detail: `+${rate}% of transport fare`,
            amount,
          });
          if (svc.id === 'cold_chain') coldChainCharge = amount;
        }
      } else {
        // flat RM toggle
        if (Boolean(val) && rate > 0) {
          const amount = roundMoney(rate);
          addonsTotal = roundMoney(addonsTotal + amount);
          dynamicAddonItems.push({
            key: `svc-${svc.id}`,
            label: svc.name || 'Add-On Service',
            detail: svc.description || 'Flat add-on charge',
            amount,
          });
          if (svc.id === 'tailgate') tailgateCharge = amount;
          if (svc.id === 'pallet_jack') palletJackCharge = amount;
          if (svc.id === 'special_handling') specialHandlingCharge = amount;
        }
      }
    });
  } else {
    // Legacy compatibility mode
    const loadersCount = Math.floor(sanitizePositive(input.loadersCount));
    const waitingHours = sanitizePositive(input.waitingHours);

    loadersCharge = roundMoney(
      loadersCount * sanitizePositive(rules.loaderFeePerPerson ?? 80)
    );
    waitingCharge = roundMoney(
      waitingHours * sanitizePositive(rules.waitingFeePerHour ?? 45)
    );
    tailgateCharge = input.tailgate
      ? roundMoney(sanitizePositive(rules.tailgateFee ?? 90))
      : 0;
    palletJackCharge = input.palletJack
      ? roundMoney(sanitizePositive(rules.palletJackFee ?? 60))
      : 0;
    const coldChainPercent = sanitizePositive(rules.coldChainPercent ?? 20);
    coldChainCharge = input.coldChain
      ? roundMoney(transportSubtotal * (coldChainPercent / 100))
      : 0;
    specialHandlingCharge = input.specialHandling
      ? roundMoney(sanitizePositive(rules.specialHandlingFee ?? 120))
      : 0;

    addonsTotal = roundMoney(
      loadersCharge +
        waitingCharge +
        tailgateCharge +
        palletJackCharge +
        coldChainCharge +
        specialHandlingCharge
    );

    if (loadersCharge > 0) {
      dynamicAddonItems.push({
        key: 'loaders',
        label: 'Extra Loaders / Manpower',
        detail: `${loadersCount} worker${loadersCount > 1 ? 's' : ''} × ${formatRM(rules.loaderFeePerPerson)}`,
        amount: loadersCharge,
      });
    }
    if (waitingCharge > 0) {
      dynamicAddonItems.push({
        key: 'waiting',
        label: 'Waiting / Detention Time',
        detail: `${waitingHours} hr${waitingHours !== 1 ? 's' : ''} × ${formatRM(rules.waitingFeePerHour)}/hr`,
        amount: waitingCharge,
      });
    }
    if (tailgateCharge > 0) {
      dynamicAddonItems.push({
        key: 'tailgate',
        label: 'Tailgate / Hydraulic Lift',
        detail: 'Liftgate truck equipment',
        amount: tailgateCharge,
      });
    }
    if (palletJackCharge > 0) {
      dynamicAddonItems.push({
        key: 'pallet-jack',
        label: 'Pallet Jack / Forklift Assist',
        detail: 'Loading & unloading equipment',
        amount: palletJackCharge,
      });
    }
    if (coldChainCharge > 0) {
      dynamicAddonItems.push({
        key: 'cold-chain',
        label: 'Cold Chain / Refrigerated',
        detail: `+${coldChainPercent}% temperature-controlled`,
        amount: coldChainCharge,
      });
    }
    if (specialHandlingCharge > 0) {
      dynamicAddonItems.push({
        key: 'special-handling',
        label: 'Fragile / Bonded Handling',
        detail: 'Secured & special care cargo',
        amount: specialHandlingCharge,
      });
    }
  }

  // 7. Fuel surcharge (applies to distance-based transport subtotal; excluded on all-in fixed zone rates)
  const fuelSurchargePercent = sanitizePositive(rules.fuelSurchargePercent ?? 8);
  const fuelSurcharge =
    input.includeFuelSurcharge && !isZonePricingActive
      ? roundMoney(transportSubtotal * (fuelSurchargePercent / 100))
      : 0;

  // 8. Pass-through tolls & custom line items
  const tollsCharge = roundMoney(sanitizePositive(input.tolls));
  const customItems = Array.isArray(input.customItems)
    ? input.customItems
        .map((item) => ({
          id: item.id,
          label: String(item.label || '').trim() || 'Custom Charge',
          amount: roundMoney(Number(item.amount) || 0),
        }))
        .filter((item) => item.amount !== 0)
    : [];
  const customItemsTotal = roundMoney(
    customItems.reduce((sum, item) => sum + item.amount, 0)
  );

  // 9. Discount (on pre-toll freight charges or total before tax)
  const preDiscountSubtotal = roundMoney(
    Math.max(
      0,
      transportSubtotal +
        overweightCharge +
        extraPalletCharge +
        serviceSurcharge +
        addonsTotal +
        fuelSurcharge +
        tollsCharge +
        customItemsTotal
    )
  );

  const discountType = input.discountType || 'percent'; // 'percent' | 'fixed'
  const discountValue = sanitizePositive(input.discountValue);
  let discountAmount = 0;
  if (discountValue > 0) {
    if (discountType === 'percent') {
      const clampedPct = Math.min(100, discountValue);
      discountAmount = roundMoney(preDiscountSubtotal * (clampedPct / 100));
    } else {
      discountAmount = roundMoney(Math.min(preDiscountSubtotal, discountValue));
    }
  }

  const subtotalAfterDiscount = roundMoney(
    Math.max(0, preDiscountSubtotal - discountAmount)
  );

  // 10. SST (Malaysian Sales & Service Tax - excludes pass-through highway tolls by standard practice, or on freight service charge)
  const sstPercent = sanitizePositive(rules.sstPercent ?? 6);
  const taxableAmount = roundMoney(Math.max(0, subtotalAfterDiscount - tollsCharge));
  const sstAmount = input.includeSst
    ? roundMoney(taxableAmount * (sstPercent / 100))
    : 0;

  const calculatedGrandTotal = roundMoney(subtotalAfterDiscount + sstAmount);
  const hasCustomOverride =
    input.customPriceEnabled &&
    input.customPriceOverride !== '' &&
    input.customPriceOverride !== null &&
    input.customPriceOverride !== undefined &&
    Number.isFinite(Number(input.customPriceOverride)) &&
    Number(input.customPriceOverride) >= 0;

  const grandTotal = hasCustomOverride
    ? roundMoney(Number(input.customPriceOverride))
    : calculatedGrandTotal;
  const customAdjustment = hasCustomOverride
    ? roundMoney(grandTotal - calculatedGrandTotal)
    : 0;

  // Unit economics metrics
  const effectivePerKm = totalTripKm > 0 ? roundMoney(grandTotal / totalTripKm) : 0;
  const effectivePerPallet = pallets > 0 ? roundMoney(grandTotal / pallets) : 0;
  const effectivePerTon =
    weightKg > 0 ? roundMoney(grandTotal / (weightKg / 1000)) : 0;

  // Build clean itemized line items for UI / Print / WhatsApp
  const lineItems = isZonePricingActive
    ? [
        {
          key: 'zone-rate',
          label: `Shah Alam Fixed Zone Rate (${vehicle.shortName || vehicle.name})`,
          detail: `${zoneRate.city}, ${zoneRate.state} (${zoneRate.postcode}) · Shah Alam → Destination → Shah Alam`,
          amount: zonePrice,
          alwaysShow: true,
        },
      ]
    : [
        {
          key: 'base',
          label: `${vehicle.name} Base Rate`,
          detail: `Includes first ${includedKm} km`,
          amount: baseRate,
          alwaysShow: true,
        },
        {
          key: 'distance',
          label: 'Outbound Distance Charge',
          detail:
            billableOutboundKm > 0
              ? `${billableOutboundKm} billable km × ${formatRM(perKmRate)}/km`
              : `Within ${includedKm} km base allowance`,
          amount: outboundDistanceCharge,
          alwaysShow: true,
        },
      ];

  if (!isZonePricingActive && tripType !== 'one-way') {
    lineItems.push({
      key: 'return-leg',
      label:
        tripType === 'round-loaded'
          ? 'Round-Trip Return (Backload)'
          : 'Round-Trip Return (Empty)',
      detail: `${oneWayDistanceKm} km × ${formatRM(perKmRate)} × ${returnPercentApplied}%`,
      amount: returnLegCharge,
      badge: returnSavings > 0 ? `Save ${formatRM(returnSavings)}` : null,
    });
  }

  if (multiStopCharge > 0) {
    lineItems.push({
      key: 'multi-stop',
      label: 'Multi-Stop Drop Fees',
      detail: `${extraStopsCount} extra stop${extraStopsCount > 1 ? 's' : ''} × ${formatRM(extraStopFeeUnit)}`,
      amount: multiStopCharge,
    });
  }

  if (overweightCharge > 0) {
    lineItems.push({
      key: 'overweight',
      label: 'Excess Weight Surcharge',
      detail: `+${excessWeightKg.toLocaleString()} kg (${overweightBlocks} × 100 kg)`,
      amount: overweightCharge,
      isWarning: true,
    });
  }

  if (extraPalletCharge > 0) {
    lineItems.push({
      key: 'extra-pallets',
      label: 'Extra Pallet Surcharge',
      detail: `+${excessPallets} pallet${excessPallets > 1 ? 's' : ''} over capacity`,
      amount: extraPalletCharge,
      isWarning: true,
    });
  }

  if (serviceSurcharge > 0) {
    lineItems.push({
      key: 'service-tier',
      label: `${serviceTierLabel}`,
      detail: `+${serviceSurchargePercent}% urgency surcharge`,
      amount: serviceSurcharge,
    });
  }

  dynamicAddonItems.forEach((item) => lineItems.push(item));

  if (fuelSurcharge > 0) {
    lineItems.push({
      key: 'fuel',
      label: 'Fuel Surcharge',
      detail: `${fuelSurchargePercent}% of transport fare`,
      amount: fuelSurcharge,
    });
  }

  if (tollsCharge > 0) {
    lineItems.push({
      key: 'tolls',
      label: 'Highway Tolls (Pass-through)',
      detail: 'Estimated PLUS / expressway tolls',
      amount: tollsCharge,
    });
  }

  customItems.forEach((ci, idx) => {
    lineItems.push({
      key: `custom-${ci.id || idx}`,
      label: ci.label,
      detail: ci.amount < 0 ? 'Custom deduction' : 'Custom added charge',
      amount: ci.amount,
      isDiscount: ci.amount < 0,
      isCustom: true,
    });
  });

  if (discountAmount > 0) {
    lineItems.push({
      key: 'discount',
      label: 'Client Discount',
      detail:
        discountType === 'percent'
          ? `${Math.min(100, discountValue)}% off`
          : 'Flat discount',
      amount: -discountAmount,
      isDiscount: true,
    });
  }

  return {
    mode: 'lorry',
    vehicle,
    isZonePricingActive,
    zoneRate,
    zonePrice,
    oneWayDistanceKm,
    billableOutboundKm,
    totalTripKm,
    extraStopsCount,
    tripType,
    serviceTier,
    serviceTierLabel,
    weightKg,
    pallets,
    cbm,
    capacity: {
      weightUtilPct,
      palletUtilPct,
      cbmUtilPct,
      excessWeightKg,
      excessPallets,
      isOverCapacity,
      recommendedVehicle,
    },
    amounts: {
      baseRate: isZonePricingActive ? 0 : baseRate,
      zonePrice: isZonePricingActive ? zonePrice : 0,
      outboundDistanceCharge,
      returnLegCharge,
      returnSavings,
      multiStopCharge,
      overweightCharge,
      extraPalletCharge,
      transportSubtotal,
      serviceSurcharge,
      loadersCharge,
      waitingCharge,
      tailgateCharge,
      palletJackCharge,
      coldChainCharge,
      specialHandlingCharge,
      addonsTotal,
      fuelSurcharge,
      tollsCharge,
      customItemsTotal,
      preDiscountSubtotal,
      discountAmount,
      subtotalAfterDiscount,
      taxableAmount,
      sstPercent,
      sstAmount,
      calculatedGrandTotal,
      hasCustomOverride,
      customAdjustment,
      grandTotal,
    },
    metrics: {
      effectivePerKm,
      effectivePerPallet,
      effectivePerTon,
    },
    lineItems,
  };
}

/**
 * Calculate Container Rental (Min 6 Months) or Purchase quote + Delivery/Pickup transport.
 */
export function calculateContainerQuote(input, rateCard) {
  const containers = rateCard?.containers || [];
  const cRules = rateCard?.containerRules || {};
  const rules = rateCard?.rules || {};
  const container =
    containers.find((c) => c.id === input.containerId) || containers[0];

  if (!container) {
    throw new Error('No container products configured in rate card.');
  }

  const dealType = input.containerDealType || 'rental'; // 'rental' | 'purchase'
  const qty = Math.max(1, Math.floor(sanitizePositive(input.containerQty ?? 1)));
  const minMonths = Math.max(1, Math.floor(sanitizePositive(cRules.minRentalMonths ?? 6)));
  const months = Math.max(minMonths, Math.floor(sanitizePositive(input.rentalMonths ?? minMonths)));
  const billingMode = input.rentalBillingMode || cRules.rentalBillingMode || 'per-month';

  // 1. Product charge (Rental or Purchase)
  let productCharge = 0;
  let productLabel = '';
  let productDetail = '';

  if (dealType === 'purchase') {
    const unitPrice = roundMoney(sanitizePositive(container.purchasePrice));
    productCharge = roundMoney(unitPrice * qty);
    productLabel = `${container.name} (Purchase)`;
    productDetail = `${qty} unit${qty > 1 ? 's' : ''} × ${formatRM(unitPrice)}`;
  } else {
    const unitRent = roundMoney(sanitizePositive(container.rentalPrice));
    if (billingMode === 'per-term') {
      const terms = roundMoney(months / minMonths);
      productCharge = roundMoney(unitRent * terms * qty);
      productLabel = `${container.name} Rental (${months} mos)`;
      productDetail = `${qty} unit${qty > 1 ? 's' : ''} × ${formatRM(unitRent)} per ${minMonths}-mo term`;
    } else {
      productCharge = roundMoney(unitRent * months * qty);
      productLabel = `${container.name} Rental (${months} mos)`;
      productDetail = `${qty} unit${qty > 1 ? 's' : ''} × ${months} mos × ${formatRM(unitRent)}/mo (min ${minMonths} mos)`;
    }
  }

  // 2. Transport / Delivery & Pickup + Multi-Drop support
  const intermediateStops = Array.isArray(input.stops) ? input.stops : [];
  const extraStopsCount = intermediateStops.length;
  const stopsLegKm = intermediateStops.reduce(
    (sum, s) => sum + sanitizePositive(s.legKm),
    0
  );
  const distanceKm = roundMoney(stopsLegKm + sanitizePositive(input.destinationKm));
  const extraStopFeeUnit = sanitizePositive(rules.extraStopFee ?? 50);
  const multiStopCharge = roundMoney(extraStopsCount * extraStopFeeUnit);
  const transportMode = input.containerTransportMode || 'klang-valley'; // 'klang-valley' | 'outstation' | 'self-collect'
  const kvBaseFee = roundMoney(
    sanitizePositive(container.kvTransportFee ?? cRules.kvTransportFee ?? 5000)
  );
  const kvRadiusKm = sanitizePositive(cRules.kvIncludedKm ?? 50);
  const outstationPerKm = sanitizePositive(cRules.outstationPerKmRate ?? 8.5);

  let transportBaseCharge = 0;
  let outstationExtraKm = 0;
  let outstationCharge = 0;

  if (transportMode === 'klang-valley') {
    transportBaseCharge = roundMoney(kvBaseFee * qty);
  } else if (transportMode === 'outstation') {
    transportBaseCharge = roundMoney(kvBaseFee * qty);
    outstationExtraKm = Math.max(0, roundMoney(distanceKm - kvRadiusKm));
    outstationCharge = roundMoney(outstationExtraKm * outstationPerKm * qty);
  }

  const transportSubtotal = roundMoney(
    transportBaseCharge + outstationCharge + multiStopCharge
  );

  // 3. Dynamic Additional Services
  const servicesCatalog = Array.isArray(rateCard?.services) ? rateCard.services : [];
  const serviceValues = input.serviceValues || {};
  const dynamicAddonItems = [];
  let addonsTotal = 0;

  servicesCatalog.forEach((svc) => {
    const val = serviceValues[svc.id];
    const rate = sanitizePositive(svc.rate);
    if (svc.chargeType === 'stepper') {
      const sQty = sanitizePositive(val);
      if (sQty > 0 && rate > 0) {
        const amt = roundMoney(sQty * rate);
        addonsTotal = roundMoney(addonsTotal + amt);
        const unitLabel = svc.unit || 'unit';
        const plural = sQty !== 1 && !unitLabel.endsWith('s') ? 's' : '';
        dynamicAddonItems.push({
          key: `svc-${svc.id}`,
          label: svc.name || 'Add-On Service',
          detail: `${sQty} ${unitLabel}${plural} × ${formatRM(rate)}/${unitLabel}`,
          amount: amt,
        });
      }
    } else if (svc.chargeType === 'percent') {
      if (Boolean(val) && rate > 0) {
        const baseForPct = transportSubtotal > 0 ? transportSubtotal : productCharge;
        const amt = roundMoney(baseForPct * (rate / 100));
        addonsTotal = roundMoney(addonsTotal + amt);
        dynamicAddonItems.push({
          key: `svc-${svc.id}`,
          label: svc.name || 'Add-On Surcharge',
          detail: `+${rate}% surcharge`,
          amount: amt,
        });
      }
    } else if (Boolean(val) && rate > 0) {
      const amt = roundMoney(rate);
      addonsTotal = roundMoney(addonsTotal + amt);
      dynamicAddonItems.push({
        key: `svc-${svc.id}`,
        label: svc.name || 'Add-On Service',
        detail: svc.description || 'Flat add-on charge',
        amount: amt,
      });
    }
  });

  // 4. Custom Line Items & Discount
  const customItems = Array.isArray(input.customItems)
    ? input.customItems
        .map((item) => ({
          id: item.id,
          label: String(item.label || '').trim() || 'Custom Charge',
          amount: roundMoney(Number(item.amount) || 0),
        }))
        .filter((item) => item.amount !== 0)
    : [];
  const customItemsTotal = roundMoney(
    customItems.reduce((sum, item) => sum + item.amount, 0)
  );

  const preDiscountSubtotal = roundMoney(
    Math.max(0, productCharge + transportSubtotal + addonsTotal + customItemsTotal)
  );

  const discountType = input.discountType || 'percent';
  const discountValue = sanitizePositive(input.discountValue);
  let discountAmount = 0;
  if (discountValue > 0) {
    discountAmount =
      discountType === 'percent'
        ? roundMoney(preDiscountSubtotal * (Math.min(100, discountValue) / 100))
        : roundMoney(Math.min(preDiscountSubtotal, discountValue));
  }

  const subtotalAfterDiscount = roundMoney(
    Math.max(0, preDiscountSubtotal - discountAmount)
  );

  const sstPercent = sanitizePositive(rules.sstPercent ?? 6);
  const sstAmount = input.includeSst
    ? roundMoney(subtotalAfterDiscount * (sstPercent / 100))
    : 0;

  const calculatedGrandTotal = roundMoney(subtotalAfterDiscount + sstAmount);
  const hasCustomOverride =
    input.customPriceEnabled &&
    input.customPriceOverride !== '' &&
    input.customPriceOverride !== null &&
    input.customPriceOverride !== undefined &&
    Number.isFinite(Number(input.customPriceOverride)) &&
    Number(input.customPriceOverride) >= 0;

  const grandTotal = hasCustomOverride
    ? roundMoney(Number(input.customPriceOverride))
    : calculatedGrandTotal;
  const customAdjustment = hasCustomOverride
    ? roundMoney(grandTotal - calculatedGrandTotal)
    : 0;

  const lineItems = [
    {
      key: 'container-product',
      label: productLabel,
      detail: productDetail,
      amount: productCharge,
      alwaysShow: true,
    },
  ];

  if (transportBaseCharge > 0) {
    lineItems.push({
      key: 'kv-transport',
      label: 'Transport (Klang Valley)',
      detail: `Delivery and Pickup · ${qty} unit${qty > 1 ? 's' : ''} × ${formatRM(kvBaseFee)}`,
      amount: transportBaseCharge,
    });
  } else {
    lineItems.push({
      key: 'kv-transport',
      label: 'Transport (Self-Collect)',
      detail: 'Customer arranges haulage',
      amount: 0,
    });
  }

  if (outstationCharge > 0) {
    lineItems.push({
      key: 'outstation-km',
      label: 'Outstation Distance Surcharge',
      detail: `${outstationExtraKm} km beyond ${kvRadiusKm} km KV radius × ${formatRM(outstationPerKm)}/km × ${qty}`,
      amount: outstationCharge,
    });
  }

  if (multiStopCharge > 0) {
    lineItems.push({
      key: 'multi-stop',
      label: 'Extra Drop Point Fees',
      detail: `${extraStopsCount} extra drop point${extraStopsCount > 1 ? 's' : ''} × ${formatRM(extraStopFeeUnit)}`,
      amount: multiStopCharge,
    });
  }

  dynamicAddonItems.forEach((item) => lineItems.push(item));

  customItems.forEach((ci, idx) => {
    lineItems.push({
      key: `custom-${ci.id || idx}`,
      label: ci.label,
      detail: ci.amount < 0 ? 'Custom deduction' : 'Custom added charge',
      amount: ci.amount,
      isDiscount: ci.amount < 0,
      isCustom: true,
    });
  });

  if (discountAmount > 0) {
    lineItems.push({
      key: 'discount',
      label: 'Client Discount',
      detail:
        discountType === 'percent'
          ? `${Math.min(100, discountValue)}% off`
          : 'Flat discount',
      amount: -discountAmount,
      isDiscount: true,
    });
  }

  return {
    mode: 'container',
    container,
    dealType,
    qty,
    months: dealType === 'rental' ? months : 0,
    billingMode,
    transportMode,
    totalTripKm: distanceKm,
    oneWayDistanceKm: distanceKm,
    extraStopsCount,
    tripType: 'one-way',
    serviceTierLabel:
      dealType === 'purchase'
        ? `Container Purchase (${container.shortName})`
        : `Container Rental · ${months} Months`,
    vehicle: {
      name: `${container.name} (${dealType === 'purchase' ? 'Purchase' : `${months}m Rental`})`,
      perKmRate: outstationPerKm,
      baseRate: kvBaseFee,
      maxWeightKg: 28000,
      maxPallets: container.id === '40ft' ? 22 : 11,
    },
    weightKg: 0,
    pallets: 0,
    cbm: 0,
    capacity: {
      weightUtilPct: 0,
      palletUtilPct: 0,
      cbmUtilPct: 0,
      excessWeightKg: 0,
      excessPallets: 0,
      isOverCapacity: false,
      recommendedVehicle: null,
    },
    amounts: {
      productCharge,
      transportBaseCharge,
      outstationCharge,
      transportSubtotal,
      addonsTotal,
      customItemsTotal,
      preDiscountSubtotal,
      discountAmount,
      subtotalAfterDiscount,
      sstPercent,
      sstAmount,
      calculatedGrandTotal,
      hasCustomOverride,
      customAdjustment,
      grandTotal,
    },
    metrics: {
      effectivePerKm: distanceKm > 0 ? roundMoney(grandTotal / distanceKm) : 0,
      effectivePerUnit: roundMoney(grandTotal / qty),
      effectivePerMonth: dealType === 'rental' ? roundMoney(grandTotal / months) : 0,
      effectivePerPallet: 0,
      effectivePerTon: 0,
    },
    lineItems,
  };
}

/**
 * Calculate Cold Room Rental & Warehouse Handling quote (Sheet 2: Cold Room).
 */
export function calculateColdRoomQuote(input, rateCard) {
  const items = Array.isArray(rateCard?.coldRoomItems) ? rateCard.coldRoomItems : [];
  const rules = rateCard?.rules || {};
  const storageItem = items.find((i) => i.isStorage) || items[0] || null;
  const storageEnabled = input.coldRoomStorageEnabled !== false;

  const minQty = Math.max(1, Math.floor(sanitizePositive(storageItem?.minQty ?? 5)));
  const minDays = Math.max(1, Math.floor(sanitizePositive(storageItem?.minDays ?? 14)));
  const pallets = storageEnabled
    ? Math.max(minQty, Math.floor(sanitizePositive(input.coldRoomPallets ?? minQty)))
    : 0;
  const days = storageEnabled
    ? Math.max(minDays, Math.floor(sanitizePositive(input.coldRoomDays ?? minDays)))
    : 0;

  const lineItems = [];
  let storageCharge = 0;
  let handlingServicesTotal = 0;
  let activeItemCount = 0;

  if (storageEnabled && storageItem) {
    const unitPrice = sanitizePositive(storageItem.price);
    storageCharge = roundMoney(pallets * days * unitPrice);
    activeItemCount += 1;
    lineItems.push({
      key: `cr-${storageItem.id}`,
      label: storageItem.name || 'Storage Charges (Frozen) per day',
      detail: `${pallets} pallets × ${days} days × ${formatRM(unitPrice)} / pallet / day (min ${minQty} pallets, ${minDays} days)`,
      amount: storageCharge,
      alwaysShow: true,
    });
  }

  const qtyMap =
    input.coldRoomQuantities && typeof input.coldRoomQuantities === 'object'
      ? input.coldRoomQuantities
      : {};

  items
    .filter((i) => !i.isStorage)
    .forEach((item) => {
      const qty = sanitizePositive(qtyMap[item.id]);
      const unitPrice = sanitizePositive(item.price);
      if (qty > 0 && unitPrice >= 0) {
        const amt = roundMoney(qty * unitPrice);
        handlingServicesTotal = roundMoney(handlingServicesTotal + amt);
        activeItemCount += 1;
        lineItems.push({
          key: `cr-${item.id}`,
          label: item.name || 'Cold Room Service',
          detail: `${qty} × ${formatRM(unitPrice)} / ${item.unit || 'unit'}`,
          amount: amt,
        });
      }
    });

  // Custom line items
  const customItems = Array.isArray(input.customItems)
    ? input.customItems
        .map((item) => ({
          id: item.id,
          label: String(item.label || '').trim() || 'Custom Charge',
          amount: roundMoney(Number(item.amount) || 0),
        }))
        .filter((item) => item.amount !== 0)
    : [];
  const customItemsTotal = roundMoney(
    customItems.reduce((sum, item) => sum + item.amount, 0)
  );

  customItems.forEach((ci, idx) => {
    lineItems.push({
      key: `custom-${ci.id || idx}`,
      label: ci.label,
      detail: ci.amount < 0 ? 'Custom deduction' : 'Custom added charge',
      amount: ci.amount,
      isDiscount: ci.amount < 0,
      isCustom: true,
    });
  });

  const preDiscountSubtotal = roundMoney(
    Math.max(0, storageCharge + handlingServicesTotal + customItemsTotal)
  );

  const discountType = input.discountType || 'percent';
  const discountValue = sanitizePositive(input.discountValue);
  let discountAmount = 0;
  if (discountValue > 0) {
    discountAmount =
      discountType === 'percent'
        ? roundMoney(preDiscountSubtotal * (Math.min(100, discountValue) / 100))
        : roundMoney(Math.min(preDiscountSubtotal, discountValue));
  }

  if (discountAmount > 0) {
    lineItems.push({
      key: 'discount',
      label: 'Client Discount',
      detail:
        discountType === 'percent'
          ? `${Math.min(100, discountValue)}% off`
          : 'Flat discount',
      amount: -discountAmount,
      isDiscount: true,
    });
  }

  const subtotalAfterDiscount = roundMoney(
    Math.max(0, preDiscountSubtotal - discountAmount)
  );

  const sstPercent = sanitizePositive(rules.sstPercent ?? 6);
  const sstAmount = input.includeSst
    ? roundMoney(subtotalAfterDiscount * (sstPercent / 100))
    : 0;

  const calculatedGrandTotal = roundMoney(subtotalAfterDiscount + sstAmount);
  const hasCustomOverride =
    input.customPriceEnabled &&
    input.customPriceOverride !== '' &&
    input.customPriceOverride !== null &&
    input.customPriceOverride !== undefined &&
    Number.isFinite(Number(input.customPriceOverride)) &&
    Number(input.customPriceOverride) >= 0;

  const grandTotal = hasCustomOverride
    ? roundMoney(Number(input.customPriceOverride))
    : calculatedGrandTotal;
  const customAdjustment = hasCustomOverride
    ? roundMoney(grandTotal - calculatedGrandTotal)
    : 0;

  return {
    mode: 'coldroom',
    storageEnabled,
    pallets,
    days,
    minQty,
    minDays,
    activeItemCount,
    totalTripKm: 0,
    oneWayDistanceKm: 0,
    extraStopsCount: 0,
    tripType: 'coldroom',
    serviceTierLabel: storageEnabled
      ? `Cold Room · ${pallets} Pallets × ${days} Days`
      : `Cold Room Handling (${activeItemCount} item${activeItemCount === 1 ? '' : 's'})`,
    vehicle: {
      name: storageEnabled
        ? `Cold Room (${pallets} Pallets × ${days} Days)`
        : 'Cold Room Services',
      baseRate: storageCharge,
      perKmRate: 0,
      maxWeightKg: pallets * 1000,
      maxPallets: pallets,
    },
    weightKg: 0,
    cbm: 0,
    capacity: {
      weightUtilPct: 0,
      palletUtilPct: 0,
      cbmUtilPct: 0,
      excessWeightKg: 0,
      excessPallets: 0,
      isOverCapacity: false,
      recommendedVehicle: null,
    },
    amounts: {
      storageCharge,
      handlingServicesTotal,
      customItemsTotal,
      preDiscountSubtotal,
      discountAmount,
      subtotalAfterDiscount,
      sstPercent,
      sstAmount,
      calculatedGrandTotal,
      hasCustomOverride,
      customAdjustment,
      grandTotal,
    },
    metrics: {
      effectivePerKm: 0,
      effectivePerPallet: pallets > 0 ? roundMoney(grandTotal / pallets) : 0,
      effectivePerDay: days > 0 ? roundMoney(grandTotal / days) : 0,
      effectivePerTon: 0,
    },
    lineItems,
  };
}

/**
 * Generate a WhatsApp-friendly quotation message.
 */
export function buildWhatsAppSummary(input, quote, company, quoteNumber = '') {
  const stops = Array.isArray(input.stops) ? input.stops : [];
  const pickup = input.pickup?.trim() || 'Pickup Point';
  const destination = input.destination?.trim() || 'Final Destination';

  const titleLabel =
    quote.mode === 'container'
      ? 'Container Quotation'
      : quote.mode === 'coldroom'
      ? 'Cold Room Rental Quotation'
      : 'Cold Truck Quotation';

  const lines = [
    `*${company?.name || 'ColdTruck Express'} — ${titleLabel}*`,
  ];
  if (quoteNumber) lines.push(`Quote Ref: ${quoteNumber}`);
  if (input.customerName?.trim()) lines.push(`Client: ${input.customerName.trim()}`);
  lines.push(`Date: ${new Date().toLocaleDateString('en-MY', { dateStyle: 'medium' })}`);
  lines.push('');

  if (quote.mode === 'coldroom') {
    lines.push(`*Cold Room Storage & Handling Details*`);
    if (quote.storageEnabled) {
      lines.push(`• Frozen Storage: ${quote.pallets} pallets × ${quote.days} days (min ${quote.minQty} pallets, ${quote.minDays} days)`);
      lines.push(`• Standard Pallet Size: 1.2m × 1.0m × 1.5m (Max 1,000 kg)`);
    } else {
      lines.push(`• Service Type: Cold Room Warehouse Handling / Unloading`);
    }
  } else if (quote.mode === 'container') {
    lines.push(`*Container Order Details*`);
    lines.push(`• Item: ${quote.container.name} × ${quote.qty} unit${quote.qty > 1 ? 's' : ''}`);
    lines.push(
      `• Type: ${quote.dealType === 'purchase' ? 'Purchase' : `Rental (${quote.months} months)`}`
    );
    lines.push(
      `• Transport: ${
        quote.transportMode === 'self-collect'
          ? 'Self-Collect'
          : quote.transportMode === 'outstation'
          ? `Outstation Delivery & Pickup (${quote.totalTripKm} km)`
          : `Klang Valley Delivery & Pickup`
      }`
    );
    lines.push(`• Pickup / Depot: ${pickup}`);
    stops.forEach((s, idx) => {
      lines.push(`• Drop Point ${idx + 1}: ${s.location?.trim() || `Drop ${idx + 1}`} (${sanitizePositive(s.legKm)} km)`);
    });
    lines.push(
      `• Drop Point ${stops.length + 1}: ${destination} (${sanitizePositive(input.destinationKm)} km)`
    );
  } else {
    const tripLabel = quote.isZonePricingActive
      ? `Shah Alam Fixed Zone Rate (Round-Trip)`
      : quote.tripType === 'round-loaded'
      ? 'Round-Trip (Return Loaded)'
      : quote.tripType === 'round-empty'
      ? 'Round-Trip (Return Empty)'
      : 'One-Way';
    lines.push(`*Route & Fleet*`);
    lines.push(`• Vehicle: ${quote.vehicle.name} (Max ${(quote.vehicle.maxWeightKg / 1000).toFixed(1)}T / ${quote.vehicle.maxPallets} pallets)`);
    lines.push(`• Pricing: ${tripLabel}`);
    if (quote.isZonePricingActive && quote.zoneRate) {
      lines.push(`• Zone Matched: ${quote.zoneRate.city}, ${quote.zoneRate.state} (${quote.zoneRate.postcode})`);
    }
    lines.push(`• Pickup: ${pickup}`);
    stops.forEach((s, idx) => {
      const typeTag = s.type === 'pickup' ? 'Pick-up' : 'Drop-off';
      lines.push(`• Stop ${idx + 1} (${typeTag}): ${s.location?.trim() || `Stop ${idx + 1}`} (${sanitizePositive(s.legKm)} km)`);
    });
    lines.push(`• Destination: ${destination}${sanitizePositive(input.destinationKm) > 0 ? ` (${sanitizePositive(input.destinationKm)} km)` : ''}`);
    if (quote.totalTripKm > 0) {
      lines.push(`• Total Distance: ${quote.totalTripKm} km${quote.tripType !== 'one-way' && !quote.isZonePricingActive ? ` (${quote.oneWayDistanceKm} km each way)` : ''}`);
    }
    if (quote.weightKg > 0 || quote.pallets > 0) {
      const cargoParts = [];
      if (quote.weightKg > 0) cargoParts.push(`${quote.weightKg.toLocaleString()} kg`);
      if (quote.pallets > 0) cargoParts.push(`${quote.pallets} pallet${quote.pallets > 1 ? 's' : ''}`);
      if (quote.cbm > 0) cargoParts.push(`${quote.cbm} CBM`);
      lines.push(`• Cargo: ${cargoParts.join(' · ')}`);
    }
  }
  lines.push('');
  lines.push(`*Price Breakdown (MYR)*`);
  quote.lineItems.forEach((item) => {
    const prefix = item.amount < 0 ? '-' : '';
    lines.push(`• ${item.label}: ${prefix}${formatRM(Math.abs(item.amount))}`);
  });
  if (input.includeSst && quote.amounts.sstAmount > 0) {
    lines.push(`• SST (${quote.amounts.sstPercent}%): ${formatRM(quote.amounts.sstAmount)}`);
  }
  if (quote.amounts.hasCustomOverride) {
    const sign = quote.amounts.customAdjustment >= 0 ? '+' : '-';
    lines.push(
      `• Custom Agreed Price Adjustment: ${sign}${formatRM(Math.abs(quote.amounts.customAdjustment))}`
    );
  }
  lines.push(`----------------------------`);
  lines.push(`*TOTAL ESTIMATE: ${formatRM(quote.amounts.grandTotal)}*`);
  if (input.notes?.trim()) {
    lines.push('');
    lines.push(`Notes: ${input.notes.trim()}`);
  }
  if (company?.phone) {
    lines.push('');
    lines.push(`Contact: ${company.phone}`);
  }

  return lines.join('\n');
}
