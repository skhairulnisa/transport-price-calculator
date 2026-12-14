import { cloneDefaultRateCard } from './defaults.js';

const RATE_CARD_KEY = 'haulrate_lorry_rate_card_v2';
const SAVED_QUOTES_KEY = 'haulrate_lorry_saved_quotes_v2';
const QUOTE_SEQ_KEY = 'haulrate_lorry_quote_seq_v2';

export function loadRateCard() {
  try {
    const raw = localStorage.getItem(RATE_CARD_KEY);
    if (!raw) return cloneDefaultRateCard();
    const parsed = JSON.parse(raw);
    const defaults = cloneDefaultRateCard();
    return {
      company: { ...defaults.company, ...(parsed.company || {}) },
      vehicles:
        Array.isArray(parsed.vehicles) && parsed.vehicles.length > 0
          ? parsed.vehicles
          : defaults.vehicles,
      rules: { ...defaults.rules, ...(parsed.rules || {}) },
      services: Array.isArray(parsed.services)
        ? parsed.services
        : defaults.services,
      containers:
        Array.isArray(parsed.containers) && parsed.containers.length > 0
          ? parsed.containers
          : defaults.containers,
      containerRules: {
        ...defaults.containerRules,
        ...(parsed.containerRules || {}),
      },
      coldRoomItems:
        Array.isArray(parsed.coldRoomItems) && parsed.coldRoomItems.length > 0
          ? parsed.coldRoomItems
          : defaults.coldRoomItems,
      zoneOverrides: Array.isArray(parsed.zoneOverrides)
        ? parsed.zoneOverrides
        : defaults.zoneOverrides,
    };
  } catch {
    return cloneDefaultRateCard();
  }
}

export function saveRateCard(rateCard) {
  localStorage.setItem(RATE_CARD_KEY, JSON.stringify(rateCard));
}

export function resetRateCardStorage() {
  const fresh = cloneDefaultRateCard();
  saveRateCard(fresh);
  return fresh;
}

export function loadSavedQuotes() {
  try {
    const raw = localStorage.getItem(SAVED_QUOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQuotesList(quotes) {
  localStorage.setItem(SAVED_QUOTES_KEY, JSON.stringify(quotes));
}

export function nextQuoteNumber(prefix = 'HRQ') {
  const year = new Date().getFullYear();
  let seq = 1;
  try {
    seq = Number(localStorage.getItem(QUOTE_SEQ_KEY) || '0') + 1;
    localStorage.setItem(QUOTE_SEQ_KEY, String(seq));
  } catch {
    seq = Math.floor(Math.random() * 900) + 100;
  }
  const cleanPrefix = (prefix || 'HRQ').trim().toUpperCase();
  return `${cleanPrefix}-${year}-${String(seq).padStart(3, '0')}`;
}
