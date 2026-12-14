import {
  ROUTE_PRESETS,
  DEFAULT_SERVICES,
  SUGGESTED_SERVICES,
  DEFAULT_COLD_ROOM_ITEMS,
  getVehicleSvg,
} from './defaults.js';
import {
  calculateFreightQuote,
  calculateContainerQuote,
  calculateColdRoomQuote,
  buildWhatsAppSummary,
  formatRM,
  sanitizePositive,
} from './calculator.js';
import {
  getAllZoneRateRows,
  getZoneStates,
  findZoneRate,
  getZonePriceForVehicle,
} from './zoneRates.js';
import {
  matchLocalLocation,
  estimateLocalLegDistance,
} from './locations.js';
import {
  getLocalPlaceSuggestions,
  searchMalaysiaPlaces,
  resolvePlaceCoords,
  reverseGeocodeCoords,
  fetchRoadRoute,
} from './places.js';
import { InteractiveRouteMap } from './map.js';
import {
  ROLES,
  getUserPermissions,
  generateInviteCode,
  buildInviteUrl,
  parseInviteFromHash,
} from './access.js';
import {
  PUBLIC_APP_URL,
  isCloudAvailable,
  getCloudSession,
  onCloudAuthChange,
  signUpCloud,
  signInCloud,
  signOutCloud,
  fetchCloudRateCard,
  saveCloudRateCard,
  fetchMyCloudMembership,
  fetchCloudTeamMembers,
  inviteCloudMember,
  updateCloudMember,
  deleteCloudMember,
  fetchCloudQuotes,
  insertCloudQuote,
  deleteCloudQuote,
  uploadIssueScreenshot,
} from './cloud.js';
import {
  loadRateCard,
  saveRateCard,
  resetRateCardStorage,
  loadSavedQuotes,
  saveQuotesList,
  nextQuoteNumber,
} from './storage.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createInitialCalcState() {
  return {
    calcMode: 'lorry', // 'lorry' | 'coldroom' | 'container'
    pricingBasis: 'auto', // 'auto' | 'zone' | 'distance'
    pickup: '',
    pickupCoords: null,
    dropPoints: [
      {
        id: 'drop-1',
        location: '',
        coords: null,
        type: 'dropoff',
        legKm: 0,
      },
    ],
    tripType: 'one-way',
    vehicleId: '3ton',
    containerId: '20ft',
    containerDealType: 'rental',
    containerQty: 1,
    rentalMonths: 6,
    rentalBillingMode: 'per-month',
    containerTransportMode: 'klang-valley',
    coldRoomStorageEnabled: true,
    coldRoomPallets: 5,
    coldRoomDays: 14,
    coldRoomQuantities: {},
    weightKg: 0,
    pallets: 0,
    cbm: 0,
    serviceTier: 'standard',
    serviceValues: {},
    tolls: 0,
    includeFuelSurcharge: true,
    includeSst: true,
    discountType: 'percent',
    discountValue: 0,
    customItems: [],
    customPriceEnabled: false,
    customPriceOverride: '',
    customerName: '',
    notes: '',
  };
}

let rateCard = loadRateCard();
let savedQuotes = loadSavedQuotes();
let calcState = createInitialCalcState();
let lastComputedQuote = null;
let lastRouteGeometry = null;
let lastRealDurationMin = null;
let distanceLookupToken = 0;
let routeMap = null;
let latestInvitedMember = null;

// Cloud Auth & Team state
let cloudSession = null;
let currentMembership = null; // row from public.team_members for signed-in user
let cloudTeamMembers = [];    // rows from public.team_members (loaded for Owner)
let previewMemberOverride = null; // local UI preview when Owner clicks "Preview As"
let authModalMode = 'signin'; // 'signin' | 'signup'
let cloudRateSaveTimer = null;
let feedbackType = 'improvement'; // 'improvement' | 'complaint' | 'pricing'
let feedbackAttachments = []; // [{ id, file, previewUrl }]
const GITHUB_REPO = 'skhairulnisa/transport-price-calculator';

// Price List UI filter & inline edit state
let priceListSubTab = 'coldtruck'; // 'coldtruck' | 'coldroom' | 'container' | 'distance'
let priceListEditMode = false;
let zoneSelectedTonne = '1ton';    // '1ton' | '3ton' | '5ton'
let zoneSearchQuery = '';
let zoneStateFilter = 'ALL';
let zoneRowLimit = 100;

// Autocomplete controller state
let activeAutocomplete = {
  inputEl: null,
  role: null, // 'pickup' | 'drop'
  dropIndex: -1,
  items: [],
  highlightedIdx: -1,
  abortController: null,
  debounceTimer: null,
};

// ==================== DOM REFERENCES ====================
const dom = {
  brandCompanyName: document.getElementById('brandCompanyName'),
  tabButtons: document.querySelectorAll('.tab-btn'),
  tabPanels: document.querySelectorAll('.tab-panel'),
  priceListTabBtn: document.getElementById('priceListTabBtn'),
  ratesTabBtn: document.getElementById('ratesTabBtn'),
  quotesTabBtn: document.getElementById('quotesTabBtn'),
  accessTabBtn: document.getElementById('accessTabBtn'),
  savedQuotesCount: document.getElementById('savedQuotesCount'),
  teamMembersCount: document.getElementById('teamMembersCount'),
  cloudStatusPill: document.getElementById('cloudStatusPill'),
  openAuthBtn: document.getElementById('openAuthBtn'),
  signOutBtn: document.getElementById('signOutBtn'),
  activeUserPill: document.getElementById('activeUserPill'),
  activeUserAvatar: document.getElementById('activeUserAvatar'),
  activeUserName: document.getElementById('activeUserName'),
  activeUserRole: document.getElementById('activeUserRole'),
  returnOwnerBtn: document.getElementById('returnOwnerBtn'),
  placesDropdown: document.getElementById('placesDropdown'),

  // Mode Switcher & Container / Cold Room / Zone Controls
  modeBtns: document.querySelectorAll('[data-calc-mode]'),
  routeSection: document.getElementById('routeSection'),
  routeMapPanel: document.querySelector('.route-map-panel'),
  lorryVehicleSection: document.getElementById('lorryVehicleSection'),
  zoneMatchBanner: document.getElementById('zoneMatchBanner'),
  zoneMatchBadge: document.getElementById('zoneMatchBadge'),
  zoneMatchTitle: document.getElementById('zoneMatchTitle'),
  zoneMatchSub: document.getElementById('zoneMatchSub'),
  zoneModeToggleWrap: document.getElementById('zoneModeToggleWrap'),
  zoneModeBtns: document.querySelectorAll('[data-zone-mode]'),
  coldRoomSection: document.getElementById('coldRoomSection'),
  editColdRoomLink: document.getElementById('editColdRoomLink'),
  coldRoomStorageToggle: document.getElementById('coldRoomStorageToggle'),
  coldRoomStorageRateTag: document.getElementById('coldRoomStorageRateTag'),
  coldRoomStorageNote: document.getElementById('coldRoomStorageNote'),
  coldRoomStorageSteppers: document.getElementById('coldRoomStorageSteppers'),
  coldRoomMinPalletsHint: document.getElementById('coldRoomMinPalletsHint'),
  coldRoomMinDaysHint: document.getElementById('coldRoomMinDaysHint'),
  crPalletsMinus: document.getElementById('crPalletsMinus'),
  crPalletsPlus: document.getElementById('crPalletsPlus'),
  crPalletsVal: document.getElementById('crPalletsVal'),
  crDaysMinus: document.getElementById('crDaysMinus'),
  crDaysPlus: document.getElementById('crDaysPlus'),
  crDaysVal: document.getElementById('crDaysVal'),
  clearColdRoomQtyBtn: document.getElementById('clearColdRoomQtyBtn'),
  coldRoomItemsList: document.getElementById('coldRoomItemsList'),
  additionalServicesSection: document.getElementById('additionalServicesSection'),
  fuelSurchargeWrap: document.getElementById('fuelSurchargeWrap'),
  containerProductSection: document.getElementById('containerProductSection'),
  lorrySpeedStrip: document.getElementById('lorrySpeedStrip'),
  lorryCargoBlock: document.getElementById('lorryCargoBlock'),
  cargoSectionLabel: document.getElementById('cargoSectionLabel'),
  editContainersLink: document.getElementById('editContainersLink'),
  dealTypeBtns: document.querySelectorAll('[data-deal-type]'),
  minMonthsTag: document.getElementById('minMonthsTag'),
  minMonthsHint: document.getElementById('minMonthsHint'),
  containerGrid: document.getElementById('containerGrid'),
  containerQtyMinus: document.getElementById('containerQtyMinus'),
  containerQtyPlus: document.getElementById('containerQtyPlus'),
  containerQtyVal: document.getElementById('containerQtyVal'),
  rentalMonthsBox: document.getElementById('rentalMonthsBox'),
  rentalBillingRow: document.getElementById('rentalBillingRow'),
  rentalMonthsMinus: document.getElementById('rentalMonthsMinus'),
  rentalMonthsPlus: document.getElementById('rentalMonthsPlus'),
  rentalMonthsVal: document.getElementById('rentalMonthsVal'),
  billingModeBtns: document.querySelectorAll('[data-billing-mode]'),
  containerTransportBtns: document.querySelectorAll('[data-c-transport]'),
  kvTransportBtn: document.getElementById('kvTransportBtn'),

  // Route (Grab-style Multi-Drop)
  routePresetsList: document.getElementById('routePresetsList'),
  tripTypeBtns: document.querySelectorAll('[data-trip-type]'),
  pickupInput: document.getElementById('pickupInput'),
  swapRouteBtn: document.getElementById('swapRouteBtn'),
  dropPointsList: document.getElementById('dropPointsList'),
  addDropPointBtn: document.getElementById('addDropPointBtn'),
  dropsCounterLabel: document.getElementById('dropsCounterLabel'),
  extraStopFeeHint: document.getElementById('extraStopFeeHint'),
  recalcDistanceBtn: document.getElementById('recalcDistanceBtn'),
  distanceStatus: document.getElementById('distanceStatus'),
  distanceStatusText: document.getElementById('distanceStatusText'),
  quickPerKmInput: document.getElementById('quickPerKmInput'),
  quickRateVehicleLabel: document.getElementById('quickRateVehicleLabel'),
  openRateCardLink: document.getElementById('openRateCardLink'),

  // Vehicles
  vehicleGrid: document.getElementById('vehicleGrid'),

  // Cargo
  weightKgInput: document.getElementById('weightKgInput'),
  weightTonsHint: document.getElementById('weightTonsHint'),
  palletsInput: document.getElementById('palletsInput'),
  palletCapHint: document.getElementById('palletCapHint'),
  weightMeterText: document.getElementById('weightMeterText'),
  weightMeterBar: document.getElementById('weightMeterBar'),
  palletMeterText: document.getElementById('palletMeterText'),
  palletMeterBar: document.getElementById('palletMeterBar'),
  overloadAlert: document.getElementById('overloadAlert'),
  overloadMessage: document.getElementById('overloadMessage'),
  upgradeVehicleBtn: document.getElementById('upgradeVehicleBtn'),

  // Dynamic Services & Financials
  dynamicServicesList: document.getElementById('dynamicServicesList'),
  editServicesLink: document.getElementById('editServicesLink'),
  tierBtns: document.querySelectorAll('[data-tier]'),
  expressTierMeta: document.getElementById('expressTierMeta'),
  urgentTierMeta: document.getElementById('urgentTierMeta'),
  tollsInput: document.getElementById('tollsInput'),
  discountValueInput: document.getElementById('discountValueInput'),
  discountTypeSelect: document.getElementById('discountTypeSelect'),
  fuelSurchargeCheck: document.getElementById('fuelSurchargeCheck'),
  sstCheck: document.getElementById('sstCheck'),
  fuelPctLabel: document.getElementById('fuelPctLabel'),
  sstPctLabel: document.getElementById('sstPctLabel'),
  customerNameInput: document.getElementById('customerNameInput'),
  notesInput: document.getElementById('notesInput'),

  // Footer & Right Map/Breakdown Panel
  mapStage: document.getElementById('mapStage'),
  mapRecenterBtn: document.getElementById('mapRecenterBtn'),
  mapStyleBtn: document.getElementById('mapStyleBtn'),
  mapExpandBtn: document.getElementById('mapExpandBtn'),
  grandTotalDisplay: document.getElementById('grandTotalDisplay'),
  footerMetaLine: document.getElementById('footerMetaLine'),
  quoteTripBadge: document.getElementById('quoteTripBadge'),
  quoteRoutePreview: document.getElementById('quoteRoutePreview'),
  mapDriveBadge: document.getElementById('mapDriveBadge'),
  routeMapContainer: document.getElementById('routeMapContainer'),
  breakdownSubtitle: document.getElementById('breakdownSubtitle'),
  metricDistance: document.getElementById('metricDistance'),
  metricPerKm: document.getElementById('metricPerKm'),
  metricPerPallet: document.getElementById('metricPerPallet'),
  quoteBreakdownList: document.getElementById('quoteBreakdownList'),
  customPriceBox: document.getElementById('customPriceBox'),
  addCustomItemBtn: document.getElementById('addCustomItemBtn'),
  customItemsEditor: document.getElementById('customItemsEditor'),
  customPriceToggle: document.getElementById('customPriceToggle'),
  customPriceInputWrap: document.getElementById('customPriceInputWrap'),
  customPriceOverrideInput: document.getElementById('customPriceOverrideInput'),
  customOverrideRow: document.getElementById('customOverrideRow'),
  customOverrideAdjDisplay: document.getElementById('customOverrideAdjDisplay'),
  grandTotalLabel: document.getElementById('grandTotalLabel'),
  subtotalDisplay: document.getElementById('subtotalDisplay'),
  sstRow: document.getElementById('sstRow'),
  sstRowLabel: document.getElementById('sstRowLabel'),
  sstDisplay: document.getElementById('sstDisplay'),
  grandTotalFooter: document.getElementById('grandTotalFooter'),
  saveQuoteBtn: document.getElementById('saveQuoteBtn'),
  copyWhatsappBtn: document.getElementById('copyWhatsappBtn'),
  printQuoteBtn: document.getElementById('printQuoteBtn'),
  resetCalcBtn: document.getElementById('resetCalcBtn'),

  // Unified Price List Tab
  priceListCompanyTitle: document.getElementById('priceListCompanyTitle'),
  priceListContent: document.getElementById('priceListContent'),
  copyPriceListWaBtn: document.getElementById('copyPriceListWaBtn'),
  printPriceListBtn: document.getElementById('printPriceListBtn'),
  priceListEditRatesBtn: document.getElementById('priceListEditRatesBtn'),

  // Rate Card Tab
  rateCardVehiclesBody: document.getElementById('rateCardVehiclesBody'),
  rateCardColdRoomBody: document.getElementById('rateCardColdRoomBody'),
  coldRoomRateCardSection: document.getElementById('coldRoomRateCardSection'),
  addColdRoomItemBtn: document.getElementById('addColdRoomItemBtn'),
  zoneOverrideForm: document.getElementById('zoneOverrideForm'),
  zoneOvPostcode: document.getElementById('zoneOvPostcode'),
  zoneOvCity: document.getElementById('zoneOvCity'),
  zoneOvState: document.getElementById('zoneOvState'),
  zoneOvP1: document.getElementById('zoneOvP1'),
  zoneOvP3: document.getElementById('zoneOvP3'),
  zoneOvP5: document.getElementById('zoneOvP5'),
  zoneOverridesList: document.getElementById('zoneOverridesList'),
  rateCardContainersBody: document.getElementById('rateCardContainersBody'),
  containerRateCardSection: document.getElementById('containerRateCardSection'),
  addContainerBtn: document.getElementById('addContainerBtn'),
  containerRuleInputs: document.querySelectorAll('[data-crule]'),
  rateCardServicesBody: document.getElementById('rateCardServicesBody'),
  suggestedServicesList: document.getElementById('suggestedServicesList'),
  addCustomServiceBtn: document.getElementById('addCustomServiceBtn'),
  servicesRateCardSection: document.getElementById('servicesRateCardSection'),
  addVehicleBtn: document.getElementById('addVehicleBtn'),
  exportRatesBtn: document.getElementById('exportRatesBtn'),
  importRatesInput: document.getElementById('importRatesInput'),
  resetRatesBtn: document.getElementById('resetRatesBtn'),
  ruleInputs: document.querySelectorAll('[data-rule]'),
  companyInputs: document.querySelectorAll('[data-company]'),

  // Saved Quotes Tab
  savedQuotesList: document.getElementById('savedQuotesList'),
  clearQuotesBtn: document.getElementById('clearQuotesBtn'),

  // Team & User Access Tab
  inviteMemberForm: document.getElementById('inviteMemberForm'),
  inviteNameInput: document.getElementById('inviteNameInput'),
  inviteEmailInput: document.getElementById('inviteEmailInput'),
  inviteContactInput: document.getElementById('inviteContactInput'),
  inviteRoleSelect: document.getElementById('inviteRoleSelect'),
  latestInviteBox: document.getElementById('latestInviteBox'),
  latestInviteName: document.getElementById('latestInviteName'),
  latestInviteUrlInput: document.getElementById('latestInviteUrlInput'),
  copyInviteLinkBtn: document.getElementById('copyInviteLinkBtn'),
  copyInviteWaBtn: document.getElementById('copyInviteWaBtn'),
  teamMembersTableBody: document.getElementById('teamMembersTableBody'),

  // Cloud Auth Modal
  authModal: document.getElementById('authModal'),
  authModalBadge: document.getElementById('authModalBadge'),
  authModalTitle: document.getElementById('authModalTitle'),
  authModalDesc: document.getElementById('authModalDesc'),
  closeAuthModalBtn: document.getElementById('closeAuthModalBtn'),
  authModeBtns: document.querySelectorAll('[data-auth-mode]'),
  authForm: document.getElementById('authForm'),
  authNameField: document.getElementById('authNameField'),
  authNameInput: document.getElementById('authNameInput'),
  authEmailInput: document.getElementById('authEmailInput'),
  authPasswordInput: document.getElementById('authPasswordInput'),
  authErrorMsg: document.getElementById('authErrorMsg'),
  authSuccessMsg: document.getElementById('authSuccessMsg'),
  authSubmitBtn: document.getElementById('authSubmitBtn'),

  // Feedback & GitHub Issues Tab
  feedbackForm: document.getElementById('feedbackForm'),
  feedbackTypeBtns: document.querySelectorAll('[data-fb-type]'),
  feedbackTitleInput: document.getElementById('feedbackTitleInput'),
  feedbackDescInput: document.getElementById('feedbackDescInput'),
  feedbackFilesInput: document.getElementById('feedbackFilesInput'),
  screenshotDropzone: document.getElementById('screenshotDropzone'),
  feedbackThumbnails: document.getElementById('feedbackThumbnails'),
  feedbackPrioritySelect: document.getElementById('feedbackPrioritySelect'),
  feedbackNameInput: document.getElementById('feedbackNameInput'),
  feedbackContactInput: document.getElementById('feedbackContactInput'),
  feedbackSubmitBtn: document.getElementById('feedbackSubmitBtn'),
  feedbackApiStatusHint: document.getElementById('feedbackApiStatusHint'),
  feedbackResultBox: document.getElementById('feedbackResultBox'),
  refreshIssuesBtn: document.getElementById('refreshIssuesBtn'),
  githubIssuesList: document.getElementById('githubIssuesList'),

  // Print & Toast
  printQuotationSheet: document.getElementById('printQuotationSheet'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2600);
}

async function copyTextSafe(text, msg) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  showToast(msg);
}

function switchTab(tabId) {
  hidePlacesDropdown();
  dom.tabButtons.forEach((btn) => {
    const isActive = btn.dataset.tab === tabId;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });
  dom.tabPanels.forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabId}`);
  });
  if (tabId === 'calculator' && routeMap) {
    routeMap.invalidateSize();
  }
  if (tabId === 'pricelist') {
    renderPriceListTab();
  }
  if (tabId === 'feedback') {
    prefillFeedbackReporter();
    loadGithubIssues();
  }
}

// ==================== DROP POINTS NORMALIZATION ====================
function ensureDropPoints(state) {
  if (!Array.isArray(state.dropPoints) || state.dropPoints.length === 0) {
    const legacyStops = Array.isArray(state.stops) ? state.stops : [];
    state.dropPoints = [
      ...legacyStops.map((s, idx) => ({
        id: s.id || `drop-legacy-${idx}`,
        location: s.location || '',
        coords: s.coords || null,
        type: s.type || 'dropoff',
        legKm: sanitizePositive(s.legKm),
      })),
      {
        id: 'drop-final',
        location: state.destination || '',
        coords: state.destinationCoords || null,
        type: 'dropoff',
        legKm: sanitizePositive(state.destinationKm),
      },
    ];
  }
  return state.dropPoints;
}

function detectMatchedZone(state = calcState) {
  const drops = ensureDropPoints(state);
  const overrides = rateCard.zoneOverrides || [];
  // Prefer final drop point first, then earlier drop points
  for (let i = drops.length - 1; i >= 0; i--) {
    const loc = drops[i]?.location;
    if (loc && loc.trim()) {
      const hit = findZoneRate(loc, overrides);
      if (hit) return hit;
    }
  }
  return null;
}

function buildCalculatorInput(state = calcState) {
  const drops = ensureDropPoints(state);
  const last = drops[drops.length - 1];
  const zoneRate = state.calcMode === 'lorry' ? detectMatchedZone(state) : null;
  const useZoneRate = Boolean(
    zoneRate && !zoneRate.notCovered && state.pricingBasis !== 'distance'
  );
  return {
    ...state,
    stops: drops.slice(0, -1),
    destination: last?.location || '',
    destinationKm: sanitizePositive(last?.legKm),
    zoneRate,
    useZoneRate,
  };
}

function getActiveQuote(state = calcState) {
  const normalized = buildCalculatorInput(state);
  if (normalized.calcMode === 'container') {
    return calculateContainerQuote(normalized, rateCard);
  }
  if (normalized.calcMode === 'coldroom') {
    return calculateColdRoomQuote(normalized, rateCard);
  }
  return calculateFreightQuote(normalized, rateCard);
}

// ==================== GOOGLE-MAPS-STYLE PLACE AUTOCOMPLETE ====================
function positionPlacesDropdown(inputEl) {
  if (!inputEl) return;
  const rect = inputEl.getBoundingClientRect();
  const width = Math.max(rect.width + 64, 300);
  const maxRight = window.innerWidth - 12;
  const left = Math.min(rect.left - 24, maxRight - width);
  dom.placesDropdown.style.left = `${Math.max(12, left)}px`;
  dom.placesDropdown.style.top = `${rect.bottom + 6}px`;
  dom.placesDropdown.style.width = `${Math.min(width, 430)}px`;
}

function hidePlacesDropdown() {
  dom.placesDropdown.classList.add('hidden');
  activeAutocomplete.highlightedIdx = -1;
}

function renderPlacesDropdown(items, loadingMsg = '') {
  activeAutocomplete.items = items;
  activeAutocomplete.highlightedIdx = items.length > 0 ? 0 : -1;

  if (items.length === 0 && !loadingMsg) {
    hidePlacesDropdown();
    return;
  }

  positionPlacesDropdown(activeAutocomplete.inputEl);

  const rowsHtml = items
    .map(
      (item, idx) => `
      <button
        type="button"
        class="place-option ${idx === 0 ? 'highlighted' : ''}"
        role="option"
        data-place-idx="${idx}"
      >
        <span class="place-pin-ic" aria-hidden="true">📍</span>
        <span class="place-text">
          <span class="place-primary">${escapeHtml(item.primary)}</span>
          <span class="place-secondary">${escapeHtml(item.secondary)}</span>
        </span>
        <span class="place-tag">${item.source === 'hub' ? 'Hub' : 'Map'}</span>
      </button>
    `
    )
    .join('');

  const statusHtml = loadingMsg
    ? `<div class="places-status-row">${escapeHtml(loadingMsg)}</div>`
    : '';

  dom.placesDropdown.innerHTML = rowsHtml + statusHtml;
  dom.placesDropdown.classList.remove('hidden');
}

function updateDropdownHighlight() {
  const options = dom.placesDropdown.querySelectorAll('.place-option');
  options.forEach((opt, idx) => {
    opt.classList.toggle('highlighted', idx === activeAutocomplete.highlightedIdx);
  });
}

function selectPlaceSuggestion(item) {
  if (!item || !activeAutocomplete.role) return;
  const coords = { lat: item.lat, lng: item.lng };

  if (activeAutocomplete.role === 'pickup') {
    calcState.pickup = item.label;
    calcState.pickupCoords = coords;
    dom.pickupInput.value = item.label;
  } else if (
    activeAutocomplete.role === 'drop' &&
    calcState.dropPoints[activeAutocomplete.dropIndex]
  ) {
    calcState.dropPoints[activeAutocomplete.dropIndex].location = item.label;
    calcState.dropPoints[activeAutocomplete.dropIndex].coords = coords;
    if (activeAutocomplete.inputEl) {
      activeAutocomplete.inputEl.value = item.label;
    }
  }

  hidePlacesDropdown();
  resolveRouteDistances({ allowOnline: true, updateTolls: true });
}

function openAutocompleteFor(inputEl, role, dropIndex = -1) {
  activeAutocomplete.inputEl = inputEl;
  activeAutocomplete.role = role;
  activeAutocomplete.dropIndex = dropIndex;

  const query = inputEl.value.trim();
  const localSuggestions = getLocalPlaceSuggestions(query, 5);
  renderPlacesDropdown(
    localSuggestions,
    query.length >= 2 ? 'Searching Malaysia addresses & landmarks…' : ''
  );

  clearTimeout(activeAutocomplete.debounceTimer);
  if (activeAutocomplete.abortController) {
    activeAutocomplete.abortController.abort();
  }

  if (query.length < 2) return;

  activeAutocomplete.debounceTimer = setTimeout(async () => {
    const controller = new AbortController();
    activeAutocomplete.abortController = controller;
    try {
      const results = await searchMalaysiaPlaces(query, controller.signal);
      if (activeAutocomplete.inputEl !== inputEl) return;
      if (results.length > 0) {
        renderPlacesDropdown(results);
      } else {
        renderPlacesDropdown([], 'No exact match found — press Enter or enter km manually.');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (activeAutocomplete.inputEl === inputEl) {
        renderPlacesDropdown(localSuggestions);
      }
    }
  }, 240);
}

function handleAutocompleteKeydown(e) {
  if (dom.placesDropdown.classList.contains('hidden')) {
    if (e.key === 'Enter') {
      e.preventDefault();
      resolveRouteDistances({ allowOnline: true, updateTolls: true });
    }
    return;
  }

  const count = activeAutocomplete.items.length;
  if (e.key === 'ArrowDown' && count > 0) {
    e.preventDefault();
    activeAutocomplete.highlightedIdx = (activeAutocomplete.highlightedIdx + 1) % count;
    updateDropdownHighlight();
  } else if (e.key === 'ArrowUp' && count > 0) {
    e.preventDefault();
    activeAutocomplete.highlightedIdx =
      (activeAutocomplete.highlightedIdx - 1 + count) % count;
    updateDropdownHighlight();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const chosen = activeAutocomplete.items[activeAutocomplete.highlightedIdx];
    if (chosen) {
      selectPlaceSuggestion(chosen);
    } else {
      hidePlacesDropdown();
      resolveRouteDistances({ allowOnline: true, updateTolls: true });
    }
  } else if (e.key === 'Escape') {
    hidePlacesDropdown();
  }
}

// ==================== MULTI-DROP DISTANCE & ROAD ROUTE RESOLUTION ====================
function setDistanceStatus(mode, message) {
  dom.distanceStatus.className = `distance-status ${mode}`;
  dom.distanceStatusText.textContent = message;
}

function estimateTollFromKm(km, isEastMalaysia = false) {
  if (isEastMalaysia || !Number.isFinite(km) || km < 25) return 0;
  return Math.round((km * 0.22) / 2) * 2;
}

function syncDropPointKmInputs() {
  const drops = ensureDropPoints(calcState);
  drops.forEach((d, idx) => {
    const kmEl = dom.dropPointsList.querySelector(
      `input[data-drop-idx="${idx}"][data-drop-field="legKm"]`
    );
    if (kmEl && document.activeElement !== kmEl) {
      kmEl.value = d.legKm;
    }
  });
}

async function resolveRouteDistances({ allowOnline = true, updateTolls = true } = {}) {
  const token = ++distanceLookupToken;
  const drops = ensureDropPoints(calcState);

  let prevText = calcState.pickup;
  let localResolvedAll = Boolean(
    calcState.pickup.trim() && drops.every((d) => d.location.trim())
  );
  let localTolls = 0;
  let localSeaCrossing = false;
  let lastLocalNote = '';

  const localLegs = drops.map((drop, idx) => {
    const leg = { from: prevText, to: drop.location, idx };
    prevText = drop.location;
    return leg;
  });

  for (const leg of localLegs) {
    const res = estimateLocalLegDistance(leg.from, leg.to);
    if (res && res.source === 'sea-crossing') {
      localSeaCrossing = true;
      lastLocalNote = res.note;
      localResolvedAll = false;
      break;
    }
    if (res && Number.isFinite(res.km)) {
      localTolls += res.toll || 0;
      lastLocalNote = res.note;
      drops[leg.idx].legKm = res.km;
    } else {
      localResolvedAll = false;
    }
  }

  if (!calcState.pickupCoords) {
    const m = matchLocalLocation(calcState.pickup);
    if (m) calcState.pickupCoords = { lat: m.lat, lng: m.lng };
  }
  drops.forEach((d) => {
    if (!d.coords) {
      const m = matchLocalLocation(d.location);
      if (m) d.coords = { lat: m.lat, lng: m.lng };
    }
  });

  if (localSeaCrossing) {
    lastRouteGeometry = null;
    lastRealDurationMin = null;
    setDistanceStatus('warn', lastLocalNote);
    recalculateAndRender();
    return;
  }

  if (localResolvedAll) {
    syncDropPointKmInputs();
    if (updateTolls) {
      calcState.tolls = localTolls;
      dom.tollsInput.value = localTolls;
    }
    const totalLocalKm = drops.reduce((s, d) => s + sanitizePositive(d.legKm), 0);
    setDistanceStatus(
      'auto',
      drops.length === 1
        ? `${lastLocalNote} (${totalLocalKm} km)`
        : `Calculated all ${drops.length} drop legs (${totalLocalKm} km)`
    );
    recalculateAndRender();
  }

  if (!allowOnline || !calcState.pickup.trim() || drops.every((d) => !d.location.trim())) {
    return;
  }

  try {
    const [pCoord, ...dropCoords] = await Promise.all([
      resolvePlaceCoords(calcState.pickup, calcState.pickupCoords),
      ...drops.map((d) => resolvePlaceCoords(d.location, d.coords)),
    ]);

    if (token !== distanceLookupToken) return;

    if (pCoord) calcState.pickupCoords = { lat: pCoord.lat, lng: pCoord.lng };
    drops.forEach((d, idx) => {
      if (dropCoords[idx]) {
        d.coords = { lat: dropCoords[idx].lat, lng: dropCoords[idx].lng };
      }
    });

    const allCoords = [calcState.pickupCoords, ...drops.map((d) => d.coords)];
    if (allCoords.some((c) => !c || !Number.isFinite(c.lat))) {
      if (!localResolvedAll) {
        setDistanceStatus('manual', 'Pick a suggestion from the dropdown or enter km manually.');
      }
      recalculateAndRender();
      return;
    }

    const roadRoute = await fetchRoadRoute(allCoords);
    if (token !== distanceLookupToken) return;

    if (roadRoute?.seaCrossing) {
      lastRouteGeometry = null;
      lastRealDurationMin = null;
      setDistanceStatus(
        'warn',
        'Sea freight crossing between Peninsular Malaysia and Sabah/Sarawak — enter overland km manually.'
      );
      recalculateAndRender();
      return;
    }

    if (roadRoute && roadRoute.legsKm.length === drops.length) {
      drops.forEach((d, idx) => {
        d.legKm = roadRoute.legsKm[idx];
      });
      syncDropPointKmInputs();

      lastRouteGeometry = roadRoute.latLngs;
      lastRealDurationMin = roadRoute.durationMin;

      if (updateTolls) {
        const isEast = allCoords[0].lng > 108;
        const estToll = estimateTollFromKm(roadRoute.totalKm, isEast);
        calcState.tolls = estToll;
        dom.tollsInput.value = estToll;
      }

      setDistanceStatus(
        'auto',
        `Live road route (${drops.length} drop${drops.length > 1 ? 's' : ''}): ${roadRoute.totalKm} km · ${formatMinutes(roadRoute.durationMin)}`
      );
      recalculateAndRender();
    }
  } catch {
    if (token !== distanceLookupToken) return;
    lastRouteGeometry = null;
    lastRealDurationMin = null;
    if (!localResolvedAll) {
      setDistanceStatus('manual', 'Offline mode — enter km manually or pick a Malaysian hub.');
    }
    recalculateAndRender();
  }
}

// ==================== MAP PIN DRAG HANDLER ====================
async function handleMapPinDrag({ role, index, lat, lng }) {
  showToast('Updating pinned location & recalculating route…');
  const coords = { lat, lng };
  const resolvedName = await reverseGeocodeCoords(lat, lng);

  if (role === 'pickup') {
    calcState.pickup = resolvedName;
    calcState.pickupCoords = coords;
    dom.pickupInput.value = resolvedName;
  } else if (role === 'drop' && calcState.dropPoints[index]) {
    calcState.dropPoints[index].location = resolvedName;
    calcState.dropPoints[index].coords = coords;
    renderDropPoints();
  }

  resolveRouteDistances({ allowOnline: true, updateTolls: true });
}

function formatMinutes(totalMin) {
  if (!Number.isFinite(totalMin) || totalMin <= 0) return '—';
  const hrs = Math.floor(totalMin / 60);
  const mins = Math.round(totalMin % 60);
  return hrs > 0 ? `~${hrs}h ${mins}m` : `~${mins} min`;
}

function formatDriveDuration(km, tripType) {
  if (Number.isFinite(lastRealDurationMin) && lastRealDurationMin > 0) {
    const mult = tripType !== 'one-way' ? 2 : 1;
    return formatMinutes(lastRealDurationMin * mult);
  }
  if (!km || km <= 0) return '—';
  const avgSpeed = km < 40 ? 45 : 70;
  return formatMinutes(Math.max(15, Math.round((km / avgSpeed) * 60)));
}

function updateInteractiveMap(quote) {
  if (!routeMap) return;
  const drops = ensureDropPoints(calcState);
  const multi = drops.length > 1;

  const waypoints = [
    {
      role: 'pickup',
      index: 0,
      tag: 'A',
      label: calcState.pickup.trim() || 'Pick-up',
      lat: calcState.pickupCoords?.lat,
      lng: calcState.pickupCoords?.lng,
      kmFromPrev: 0,
    },
    ...drops.map((d, idx) => ({
      role: 'drop',
      index: idx,
      tag: multi ? String(idx + 1) : 'B',
      label: d.location.trim() || `Drop ${idx + 1}`,
      lat: d.coords?.lat,
      lng: d.coords?.lng,
      kmFromPrev: sanitizePositive(d.legKm),
    })),
  ];

  routeMap.update({
    waypoints,
    routeLatLngs: lastRouteGeometry,
    tripType: quote.tripType,
  });

  const driveTime = formatDriveDuration(quote.totalTripKm, quote.tripType);
  dom.mapDriveBadge.textContent =
    quote.totalTripKm > 0
      ? `${quote.totalTripKm.toLocaleString()} km · ${driveTime}`
      : '0 km';
}

// ==================== CALCULATOR RENDERERS ====================
function renderPresets() {
  if (!dom.routePresetsList) return;
  dom.routePresetsList.innerHTML = ROUTE_PRESETS.map(
    (p, idx) =>
      `<button type="button" class="preset-chip" data-preset-index="${idx}">${escapeHtml(p.label)}</button>`
  ).join('');
}

function renderDropPoints() {
  const drops = ensureDropPoints(calcState);
  const multi = drops.length > 1;

  dom.dropPointsList.innerHTML = drops
    .map((drop, idx) => {
      const isLast = idx === drops.length - 1;
      const pinHtml = multi
        ? `<span class="drop-pin-num" aria-hidden="true">${idx + 1}</span>`
        : `<span class="pin-dropoff" aria-hidden="true"></span>`;
      const placeholder = multi
        ? `Drop-off ${idx + 1} (search any address, mall, factory...)`
        : 'Drop-off location (search any address, mall, factory, city...)';

      return `
        <div class="route-row ${isLast ? 'last' : ''}">
          <div class="route-rail">
            ${pinHtml}
            ${!isLast ? '<span class="rail-line" aria-hidden="true"></span>' : ''}
          </div>
          <div class="route-input-wrap">
            <input
              type="text"
              class="route-input"
              data-drop-idx="${idx}"
              data-drop-field="location"
              value="${escapeHtml(drop.location)}"
              placeholder="${escapeHtml(placeholder)}"
              autocomplete="off"
            />
          </div>
          <div class="stop-mini-controls">
            <div class="inline-km-box" title="Leg distance (auto-calculated or manual)">
              <input
                type="number"
                min="0"
                step="1"
                data-drop-idx="${idx}"
                data-drop-field="legKm"
                value="${drop.legKm}"
                aria-label="Drop point ${idx + 1} leg distance km"
              />
              <span>km</span>
            </div>
            ${
              multi
                ? `
              <button type="button" class="drop-move-btn" data-drop-move="${idx}" data-dir="-1" title="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="drop-move-btn" data-drop-move="${idx}" data-dir="1" title="Move down" ${isLast ? 'disabled' : ''}>↓</button>
              <button type="button" class="stop-del-btn" data-drop-remove="${idx}" title="Remove drop point">✕</button>
            `
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function getContainerSvg(id) {
  const is40 = String(id || '').includes('40');
  if (is40) {
    return `<svg viewBox="0 0 72 36" fill="none" aria-hidden="true">
      <rect x="4" y="6" width="64" height="24" rx="2.5" stroke="currentColor" stroke-width="2.2" fill="currentColor" fill-opacity="0.1"/>
      <line x1="14" y1="6" x2="14" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
      <line x1="24" y1="6" x2="24" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
      <line x1="34" y1="6" x2="34" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
      <line x1="44" y1="6" x2="44" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
      <line x1="54" y1="6" x2="54" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
      <text x="36" y="21" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor">40 FT</text>
    </svg>`;
  }
  return `<svg viewBox="0 0 72 36" fill="none" aria-hidden="true">
    <rect x="14" y="6" width="44" height="24" rx="2.5" stroke="currentColor" stroke-width="2.2" fill="currentColor" fill-opacity="0.1"/>
    <line x1="24" y1="6" x2="24" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
    <line x1="36" y1="6" x2="36" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
    <line x1="48" y1="6" x2="48" y2="30" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.38"/>
    <text x="36" y="21" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor">20 FT</text>
  </svg>`;
}

function renderContainers() {
  const list = rateCard.containers || [];
  if (!list.some((c) => c.id === calcState.containerId) && list.length > 0) {
    calcState.containerId = list[0].id;
  }

  const cRules = rateCard.containerRules || {};
  const minMos = Math.max(1, Math.floor(sanitizePositive(cRules.minRentalMonths ?? 6)));
  if (calcState.rentalMonths < minMos) calcState.rentalMonths = minMos;

  dom.minMonthsTag.textContent = `(Min ${minMos} mos)`;
  dom.minMonthsHint.textContent = `Min ${minMos} months`;
  dom.containerQtyVal.textContent = String(calcState.containerQty);
  dom.rentalMonthsVal.textContent = `${calcState.rentalMonths} mo`;

  const isRental = calcState.containerDealType === 'rental';
  dom.rentalMonthsBox.classList.toggle('hidden', !isRental);
  dom.rentalBillingRow.classList.toggle('hidden', !isRental);

  const selectedContainer = list.find((c) => c.id === calcState.containerId) || list[0];
  if (selectedContainer) {
    dom.kvTransportBtn.textContent = `Klang Valley (${formatRM(selectedContainer.kvTransportFee ?? cRules.kvTransportFee ?? 5000)})`;
  }

  dom.containerGrid.innerHTML = list
    .map((c) => {
      const isActive = c.id === calcState.containerId;
      const preview = calculateContainerQuote(
        buildCalculatorInput({
          ...calcState,
          containerId: c.id,
          customPriceEnabled: isActive ? calcState.customPriceEnabled : false,
        }),
        rateCard
      );
      const unitRateText = isRental
        ? `Rent ${formatRM(c.rentalPrice)}${calcState.rentalBillingMode === 'per-term' ? `/${minMos}m` : '/mo'}`
        : `Buy ${formatRM(c.purchasePrice)}`;
      return `
        <button
          type="button"
          class="lorry-card ${isActive ? 'active' : ''}"
          data-container-id="${escapeHtml(c.id)}"
          role="radio"
          aria-checked="${isActive}"
        >
          <div class="lorry-card-top">
            <div class="lorry-icon">${getContainerSvg(c.id)}</div>
            <span class="lorry-live-price">${formatRM(preview.amounts.grandTotal)}</span>
          </div>
          <div class="lorry-name">${escapeHtml(c.name)}</div>
          <div class="lorry-spec">${escapeHtml(c.dimensions || 'Standard ISO container')}</div>
          <div class="lorry-rate-line">
            <span>${escapeHtml(unitRateText)}</span>
            <span>KV ${formatRM(c.kvTransportFee ?? 5000)}</span>
          </div>
        </button>
      `;
    })
    .join('');
}

function hasEnteredRoute(state = calcState) {
  const drops = ensureDropPoints(state);
  return Boolean(
    (state.pickup && state.pickup.trim()) ||
      drops.some((d) => (d.location && d.location.trim()) || sanitizePositive(d.legKm) > 0)
  );
}

function renderZoneMatchBanner(zoneRate) {
  if (!dom.zoneMatchBanner) return;
  if (!zoneRate) {
    dom.zoneMatchBanner.classList.add('hidden');
    return;
  }

  dom.zoneMatchBanner.classList.remove('hidden', 'not-covered', 'distance-override');

  if (zoneRate.notCovered) {
    dom.zoneMatchBanner.classList.add('not-covered');
    dom.zoneMatchBadge.textContent = 'AREA NOT COVERED';
    dom.zoneMatchTitle.textContent = `${zoneRate.city}, ${zoneRate.state} (${zoneRate.postcode})`;
    dom.zoneMatchSub.textContent =
      'Not covered by standard Shah Alam Cold Truck fixed zone rates. Using manual / distance estimate.';
    dom.zoneModeToggleWrap.classList.add('hidden');
    return;
  }

  dom.zoneModeToggleWrap.classList.remove('hidden');
  const usingZone = calcState.pricingBasis !== 'distance';
  if (!usingZone) {
    dom.zoneMatchBanner.classList.add('distance-override');
    dom.zoneMatchBadge.textContent = 'ZONE AVAILABLE · USING RM/KM';
  } else {
    dom.zoneMatchBadge.textContent = '✓ SHAH ALAM FIXED ZONE RATE';
  }

  dom.zoneMatchTitle.textContent = `${zoneRate.city}, ${zoneRate.state} (${zoneRate.postcode})`;
  dom.zoneMatchSub.textContent = `1T RM ${Number(zoneRate.price1t).toLocaleString()} · 3T RM ${Number(zoneRate.price3t).toLocaleString()} · 5T RM ${Number(zoneRate.price5t).toLocaleString()} (Tanpa SST · Round-Trip)`;

  dom.zoneModeBtns.forEach((b) => {
    const mode = b.dataset.zoneMode;
    b.classList.toggle('active', usingZone ? mode === 'zone' : mode === 'distance');
  });
}

function renderColdRoomControls() {
  const items =
    Array.isArray(rateCard.coldRoomItems) && rateCard.coldRoomItems.length > 0
      ? rateCard.coldRoomItems
      : DEFAULT_COLD_ROOM_ITEMS;
  const storageItem = items.find((i) => i.isStorage) || items[0];
  const minQty = Math.max(1, Math.floor(sanitizePositive(storageItem?.minQty ?? 5)));
  const minDays = Math.max(1, Math.floor(sanitizePositive(storageItem?.minDays ?? 14)));

  if (calcState.coldRoomPallets < minQty) calcState.coldRoomPallets = minQty;
  if (calcState.coldRoomDays < minDays) calcState.coldRoomDays = minDays;

  dom.coldRoomStorageToggle.checked = calcState.coldRoomStorageEnabled !== false;
  dom.coldRoomStorageRateTag.textContent = formatRM(storageItem?.price ?? 8);
  dom.coldRoomStorageNote.textContent =
    storageItem?.note ||
    `Min ${minQty} Pallets, min ${minDays} days · Pallet: 1.2m × 1.0m × 1.5m (Max 1,000 kg)`;
  dom.coldRoomMinPalletsHint.textContent = `Min ${minQty} pallets`;
  dom.coldRoomMinDaysHint.textContent = `Min ${minDays} days`;
  dom.crPalletsVal.textContent = String(calcState.coldRoomPallets);
  dom.crDaysVal.textContent = `${calcState.coldRoomDays} d`;
  dom.coldRoomStorageSteppers.classList.toggle('hidden', calcState.coldRoomStorageEnabled === false);

  const otherItems = items.filter((i) => !i.isStorage);
  dom.coldRoomItemsList.innerHTML = otherItems
    .map((item) => {
      const qty = sanitizePositive(calcState.coldRoomQuantities?.[item.id] ?? 0);
      return `
        <div class="service-row coldroom-item-row ${qty > 0 ? 'active-qty' : ''}">
          <div class="service-info">
            <span class="service-title">${escapeHtml(item.name)}</span>
            <span class="service-sub">${formatRM(item.price)} / ${escapeHtml(item.unit || 'unit')}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</span>
          </div>
          <div class="stepper-controls">
            <button type="button" class="stepper-btn" data-cr-step="${escapeHtml(item.id)}" data-delta="-1" aria-label="Decrease ${escapeHtml(item.name)}">−</button>
            <span class="stepper-val tabular">${qty}</span>
            <button type="button" class="stepper-btn" data-cr-step="${escapeHtml(item.id)}" data-delta="1" aria-label="Increase ${escapeHtml(item.name)}">+</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderVehicles() {
  if (!rateCard.vehicles.some((v) => v.id === calcState.vehicleId)) {
    calcState.vehicleId = rateCard.vehicles[0]?.id || '';
  }

  const routeActive = hasEnteredRoute(calcState);
  const matchedZone = detectMatchedZone(calcState);
  renderZoneMatchBanner(matchedZone);
  const usingZone = Boolean(
    matchedZone && !matchedZone.notCovered && calcState.pricingBasis !== 'distance'
  );

  dom.vehicleGrid.innerHTML = rateCard.vehicles
    .map((v) => {
      const isActive = v.id === calcState.vehicleId;
      const zPrice = usingZone ? getZonePriceForVehicle(matchedZone, v.id) : null;
      let priceLabel = `From RM ${Number(v.baseRate).toFixed(0)}`;
      if (routeActive || zPrice !== null) {
        const previewQuote = calculateFreightQuote(
          buildCalculatorInput({
            ...calcState,
            vehicleId: v.id,
            customPriceEnabled: isActive ? calcState.customPriceEnabled : false,
          }),
          rateCard
        );
        priceLabel = formatRM(previewQuote.amounts.grandTotal);
      }
      const bottomLineHtml =
        zPrice !== null
          ? `<span style="color:var(--emerald);font-weight:700;">Zone RM ${Number(zPrice).toLocaleString()}</span><span>Tanpa SST</span>`
          : `<span>Base RM ${Number(v.baseRate).toFixed(0)}</span><span>RM ${Number(v.perKmRate).toFixed(2)}/km</span>`;

      return `
        <button
          type="button"
          class="lorry-card ${isActive ? 'active' : ''}"
          data-vehicle-id="${escapeHtml(v.id)}"
          role="radio"
          aria-checked="${isActive}"
        >
          <div class="lorry-card-top">
            <div class="lorry-icon">${getVehicleSvg(v.iconType)}</div>
            <span class="lorry-live-price">${escapeHtml(priceLabel)}</span>
          </div>
          <div class="lorry-name">${escapeHtml(v.name)}</div>
          <div class="lorry-spec">Max ${(v.maxWeightKg / 1000).toFixed(0)}T (${v.maxWeightKg.toLocaleString()} kg) · ${v.maxPallets} pallets</div>
          <div class="lorry-rate-line">${bottomLineHtml}</div>
        </button>
      `;
    })
    .join('');

  syncQuickPerKmControl();
}

function syncQuickPerKmControl() {
  const activeVehicle =
    rateCard.vehicles.find((v) => v.id === calcState.vehicleId) || rateCard.vehicles[0];
  if (!activeVehicle) return;
  dom.quickRateVehicleLabel.textContent = activeVehicle.shortName || activeVehicle.name;
  if (document.activeElement !== dom.quickPerKmInput) {
    dom.quickPerKmInput.value = activeVehicle.perKmRate;
  }
}

function renderDynamicRuleLabels() {
  const r = rateCard.rules;
  dom.brandCompanyName.textContent = rateCard.company.name || 'ColdTruck Express';
  dom.extraStopFeeHint.textContent = `+${formatRM(r.extraStopFee)} / extra drop`;
  dom.expressTierMeta.textContent = `Express (+${r.expressSurchargePercent}%)`;
  dom.urgentTierMeta.textContent = `Night Urgent (+${r.urgentNightSurchargePercent}%)`;
  dom.fuelPctLabel.textContent = `${r.fuelSurchargePercent}%`;
  dom.sstPctLabel.textContent = `${r.sstPercent}%`;
  renderCalculatorServices();
}

function renderCalculatorServices() {
  const services = Array.isArray(rateCard.services) ? rateCard.services : [];
  if (services.length === 0) {
    dom.dynamicServicesList.innerHTML = `<div class="empty-services-note">No add-on services configured. Add options in Rate Card settings.</div>`;
    return;
  }

  dom.dynamicServicesList.innerHTML = services
    .map((svc) => {
      const desc = svc.description ? `${svc.description} · ` : '';
      if (svc.chargeType === 'stepper') {
        const qty = sanitizePositive(calcState.serviceValues?.[svc.id] ?? 0);
        const unitLabel = svc.unit || 'unit';
        const step = Number(svc.step) > 0 ? Number(svc.step) : 1;
        const valText = unitLabel === 'hr' ? `${qty} hr` : String(qty);
        return `
          <div class="service-row ${svc.highlight ? 'highlight' : ''}">
            <div class="service-info">
              <span class="service-title">${escapeHtml(svc.name || 'Service')}</span>
              <span class="service-sub">${escapeHtml(desc)}${formatRM(svc.rate)} / ${escapeHtml(unitLabel)}</span>
            </div>
            <div class="stepper-controls">
              <button type="button" class="stepper-btn" data-svc-step="${escapeHtml(svc.id)}" data-delta="${-step}" aria-label="Decrease ${escapeHtml(svc.name)}">−</button>
              <span class="stepper-val tabular">${escapeHtml(valText)}</span>
              <button type="button" class="stepper-btn" data-svc-step="${escapeHtml(svc.id)}" data-delta="${step}" aria-label="Increase ${escapeHtml(svc.name)}">+</button>
            </div>
          </div>
        `;
      }

      const checked = Boolean(calcState.serviceValues?.[svc.id]);
      const rateBadge =
        svc.chargeType === 'percent'
          ? `+${Number(svc.rate)}%`
          : `+${formatRM(svc.rate)}`;
      return `
        <label class="service-row clickable ${svc.highlight ? 'highlight' : ''}">
          <div class="service-info">
            <span class="service-title">${escapeHtml(svc.name || 'Service')}</span>
            <span class="service-sub">${escapeHtml(desc)}${rateBadge}</span>
          </div>
          <div class="lala-switch">
            <input type="checkbox" data-svc-toggle="${escapeHtml(svc.id)}" ${checked ? 'checked' : ''} />
            <span class="slider"></span>
          </div>
        </label>
      `;
    })
    .join('');
}

function renderCustomItemsEditor() {
  const items = calcState.customItems || [];
  if (items.length === 0) {
    dom.customItemsEditor.innerHTML = '';
    return;
  }

  dom.customItemsEditor.innerHTML = items
    .map(
      (item, idx) => `
      <div class="custom-item-row">
        <input
          type="text"
          data-custom-idx="${idx}"
          data-custom-field="label"
          value="${escapeHtml(item.label)}"
          placeholder="e.g. Permit fee, Crane, Wrapping, Rebate..."
        />
        <div class="custom-amt-wrap" title="Use negative value like -50 for a rebate">
          <span>RM</span>
          <input
            type="number"
            step="1"
            data-custom-idx="${idx}"
            data-custom-field="amount"
            value="${item.amount}"
          />
        </div>
        <button type="button" class="stop-del-btn" data-custom-remove="${idx}" title="Remove custom item">✕</button>
      </div>
    `
    )
    .join('');
}

function recalculateAndRender() {
  const isContainerMode = calcState.calcMode === 'container';
  const isColdRoomMode = calcState.calcMode === 'coldroom';
  const isLorryMode = !isContainerMode && !isColdRoomMode;

  dom.routeSection.classList.toggle('hidden', isColdRoomMode);
  dom.routeMapPanel?.classList.toggle('hidden', isColdRoomMode);
  dom.lorryVehicleSection.classList.toggle('hidden', !isLorryMode);
  dom.coldRoomSection.classList.toggle('hidden', !isColdRoomMode);
  dom.containerProductSection.classList.toggle('hidden', !isContainerMode);
  dom.additionalServicesSection.classList.toggle('hidden', isColdRoomMode);
  dom.lorrySpeedStrip.classList.toggle('hidden', !isLorryMode);
  dom.lorryCargoBlock.classList.toggle('hidden', !isLorryMode);
  dom.fuelSurchargeWrap?.classList.toggle('hidden', !isLorryMode);
  dom.cargoSectionLabel.textContent = isLorryMode
    ? 'CARGO LOAD, TOLLS & CLIENT INFO'
    : 'TAX, DISCOUNT & CLIENT INFO';

  const quote = getActiveQuote(calcState);
  lastComputedQuote = quote;

  if (isColdRoomMode) {
    renderColdRoomControls();
  } else if (isContainerMode) {
    renderContainers();
  } else {
    renderVehicles();

    dom.weightTonsHint.textContent = `${(quote.weightKg / 1000).toFixed(2)} tons`;
    dom.palletCapHint.textContent = `of ${quote.vehicle.maxPallets} max`;

    const wPct = quote.capacity.weightUtilPct;
    const pPct = quote.capacity.palletUtilPct;
    dom.weightMeterText.textContent = `${quote.weightKg.toLocaleString()} / ${quote.vehicle.maxWeightKg.toLocaleString()} kg (${wPct}%)`;
    dom.weightMeterBar.style.width = `${Math.min(100, wPct)}%`;
    dom.weightMeterBar.className = `meter-fill ${wPct > 100 ? 'danger' : wPct >= 85 ? 'warn' : ''}`;

    dom.palletMeterText.textContent = `${quote.pallets} / ${quote.vehicle.maxPallets} pallets (${pPct}%)`;
    dom.palletMeterBar.style.width = `${Math.min(100, pPct)}%`;
    dom.palletMeterBar.className = `meter-fill ${pPct > 100 ? 'danger' : pPct >= 85 ? 'warn' : ''}`;

    if (quote.capacity.isOverCapacity) {
      const reasons = [];
      if (quote.capacity.excessWeightKg > 0) {
        reasons.push(`+${quote.capacity.excessWeightKg.toLocaleString()} kg over limit`);
      }
      if (quote.capacity.excessPallets > 0) {
        reasons.push(`+${quote.capacity.excessPallets} pallet(s) over limit`);
      }
      dom.overloadMessage.textContent = `${quote.vehicle.name} is ${reasons.join(' & ')}.`;
      dom.overloadAlert.classList.remove('hidden');

      if (quote.capacity.recommendedVehicle && quote.capacity.recommendedVehicle.id !== quote.vehicle.id) {
        dom.upgradeVehicleBtn.textContent = `Switch to ${quote.capacity.recommendedVehicle.shortName}`;
        dom.upgradeVehicleBtn.dataset.upgradeId = quote.capacity.recommendedVehicle.id;
        dom.upgradeVehicleBtn.classList.remove('hidden');
      } else {
        dom.upgradeVehicleBtn.classList.add('hidden');
      }
    } else {
      dom.overloadAlert.classList.add('hidden');
    }
  }

  if (!isColdRoomMode) {
    renderCalculatorServices();
  }

  const drops = ensureDropPoints(calcState);
  const routeActive = hasEnteredRoute(calcState);
  const showEmptyLorryQuote =
    isLorryMode && !routeActive && !quote.isZonePricingActive && !calcState.customPriceEnabled;

  if (showEmptyLorryQuote) {
    dom.grandTotalDisplay.textContent = 'RM 0.00';
    dom.grandTotalFooter.textContent = 'RM 0.00';
    dom.subtotalDisplay.textContent = 'RM 0.00';
    dom.footerMetaLine.textContent = `Enter pick-up & drop-off or poskod · ${quote.vehicle.name}`;
    dom.quoteRoutePreview.textContent = 'Enter pick-up & drop-off';
    dom.dropsCounterLabel.textContent = `${drops.length} drop point${drops.length > 1 ? 's' : ''} · 0 km`;
    dom.metricDistance.textContent = '0 km';
    dom.metricPerKm.textContent = '—';
    dom.metricPerPallet.textContent = '—';
    dom.quoteTripBadge.textContent =
      quote.tripType === 'round-loaded'
        ? 'Round-Trip · Backload'
        : quote.tripType === 'round-empty'
        ? 'Round-Trip · Empty'
        : 'One-Way';
    dom.breakdownSubtitle.textContent = `${quote.vehicle.name} · Type a Malaysian Poskod/Bandar for fixed Shah Alam zone rate, or any address for RM/km`;
    dom.quoteBreakdownList.innerHTML = `<div class="empty-services-note" style="grid-column:1/-1;">Enter a Malaysian postcode (e.g. 81930), bandar (e.g. Batu Pahat), or any pick-up &amp; drop-off address on the left.</div>`;
    dom.sstRow.classList.add('hidden');
    dom.customOverrideRow.classList.add('hidden');
    dom.grandTotalLabel.textContent = 'Grand Total (MYR)';
    dom.customPriceInputWrap.classList.toggle('active', Boolean(calcState.customPriceEnabled));
    dom.customPriceOverrideInput.disabled = !calcState.customPriceEnabled;
    updateInteractiveMap({ ...quote, totalTripKm: 0 });
    return;
  }

  dom.grandTotalDisplay.textContent = formatRM(quote.amounts.grandTotal);
  dom.grandTotalFooter.textContent = formatRM(quote.amounts.grandTotal);
  dom.subtotalDisplay.textContent = formatRM(quote.amounts.subtotalAfterDiscount);

  const extraDrops = Math.max(0, drops.length - 1);
  dom.dropsCounterLabel.textContent =
    extraDrops > 0
      ? `${drops.length} drop points (+${extraDrops} extra) · ${quote.oneWayDistanceKm.toLocaleString()} km`
      : `1 drop point · ${quote.oneWayDistanceKm.toLocaleString()} km`;

  const pickupLabel = calcState.pickup.trim() || (quote.isZonePricingActive ? 'Shah Alam' : 'Pick-up');
  const routeNames = [pickupLabel, ...drops.map((d, i) => d.location.trim() || `Drop ${i + 1}`)];
  dom.quoteRoutePreview.textContent =
    routeNames.length <= 3
      ? routeNames.join(' → ')
      : `${routeNames[0]} → ${routeNames[1]} → +${routeNames.length - 3} more → ${routeNames[routeNames.length - 1]}`;

  if (isColdRoomMode) {
    dom.footerMetaLine.textContent = quote.storageEnabled
      ? `Cold Room · ${quote.pallets} pallets × ${quote.days} days (${quote.activeItemCount} item${quote.activeItemCount === 1 ? '' : 's'})`
      : `Cold Room Handling · ${quote.activeItemCount} item${quote.activeItemCount === 1 ? '' : 's'}`;
    dom.breakdownSubtitle.textContent = quote.storageEnabled
      ? `Frozen Storage (${quote.pallets} pallets × ${quote.days} days) + Warehouse Handling`
      : `Cold Room Warehouse Handling & Value-Added Services`;
    dom.metricDistance.textContent = quote.storageEnabled ? `${quote.pallets} pallets` : `${quote.activeItemCount} items`;
    dom.metricPerKm.textContent = quote.storageEnabled ? `${quote.days} days` : '—';
    dom.metricPerPallet.textContent =
      quote.pallets > 0 ? `${formatRM(quote.metrics.effectivePerPallet)}` : '—';
  } else if (isContainerMode) {
    dom.footerMetaLine.textContent = `${quote.container.name} × ${quote.qty} · ${quote.dealType === 'purchase' ? 'Purchase' : `${quote.months} mos Rental`}`;
    dom.quoteTripBadge.textContent =
      quote.dealType === 'purchase' ? 'Container Purchase' : `Rental · ${quote.months} mos`;
    dom.breakdownSubtitle.textContent = `${quote.container.name} × ${quote.qty} · ${quote.transportMode === 'self-collect' ? 'Self-Collect' : quote.transportMode === 'outstation' ? 'Outstation Delivery & Pickup' : 'Klang Valley Delivery & Pickup'}`;
    dom.metricDistance.textContent = `${quote.totalTripKm.toLocaleString()} km`;
    dom.metricPerKm.textContent = formatRM(quote.metrics.effectivePerUnit);
    dom.metricPerPallet.textContent =
      quote.dealType === 'rental' ? `${formatRM(quote.metrics.effectivePerMonth)}/mo` : 'One-time';
  } else {
    const manpowerQty = sanitizePositive(calcState.serviceValues?.manpower ?? 0);
    const manpowerTag =
      manpowerQty > 0
        ? ` · ${manpowerQty} helper${manpowerQty > 1 ? 's' : ''}`
        : '';

    if (quote.isZonePricingActive && quote.zoneRate) {
      dom.footerMetaLine.textContent = `Zone ${quote.zoneRate.postcode} (${quote.zoneRate.city}) · ${quote.vehicle.name}${manpowerTag}`;
      dom.quoteTripBadge.textContent = `Shah Alam Zone · ${quote.zoneRate.postcode}`;
      dom.breakdownSubtitle.textContent = `${quote.vehicle.name} · Official Shah Alam Fixed Zone Rate (${quote.zoneRate.city}, ${quote.zoneRate.state})`;
    } else {
      dom.footerMetaLine.textContent = `${quote.totalTripKm.toLocaleString()} km · ${quote.vehicle.name}${manpowerTag}`;
      dom.quoteTripBadge.textContent =
        quote.tripType === 'round-loaded'
          ? 'Round-Trip · Backload'
          : quote.tripType === 'round-empty'
          ? 'Round-Trip · Empty'
          : 'One-Way';
      dom.breakdownSubtitle.textContent = `${quote.vehicle.name} · Base ${formatRM(quote.vehicle.baseRate)} + RM ${Number(quote.vehicle.perKmRate).toFixed(2)}/km`;
    }

    dom.metricDistance.textContent = quote.totalTripKm > 0 ? `${quote.totalTripKm.toLocaleString()} km` : (quote.isZonePricingActive ? 'Zone' : '0 km');
    dom.metricPerKm.textContent =
      quote.totalTripKm > 0 ? `${formatRM(quote.metrics.effectivePerKm)}` : (quote.isZonePricingActive ? 'Fixed' : '—');
    dom.metricPerPallet.textContent =
      quote.pallets > 0 ? `${formatRM(quote.metrics.effectivePerPallet)}` : '—';
  }

  if (quote.lineItems.length === 0) {
    dom.quoteBreakdownList.innerHTML = `<div class="empty-services-note" style="grid-column:1/-1;">Enable Frozen Storage or select warehouse handling quantities on the left to calculate.</div>`;
  } else {
    dom.quoteBreakdownList.innerHTML = quote.lineItems
      .map((item) => {
        const classes = ['breakdown-item'];
        if (item.isDiscount) classes.push('is-discount');
        if (item.isWarning) classes.push('is-warning');
        const amtText =
          item.amount < 0 ? `-${formatRM(Math.abs(item.amount))}` : formatRM(item.amount);
        return `
          <div class="${classes.join(' ')}">
            <div class="breakdown-left">
              <span class="breakdown-label">${escapeHtml(item.label)}</span>
              <span class="breakdown-detail">${escapeHtml(item.detail)}</span>
              ${item.badge ? `<span class="breakdown-badge">${escapeHtml(item.badge)}</span>` : ''}
            </div>
            <span class="breakdown-amount tabular">${amtText}</span>
          </div>
        `;
      })
      .join('');
  }

  if (calcState.includeSst && quote.amounts.sstAmount > 0) {
    dom.sstRow.classList.remove('hidden');
    dom.sstRowLabel.textContent = isColdRoomMode
      ? `SST (${quote.amounts.sstPercent}%)`
      : `SST (${quote.amounts.sstPercent}% on freight)`;
    dom.sstDisplay.textContent = formatRM(quote.amounts.sstAmount);
  } else {
    dom.sstRow.classList.add('hidden');
  }

  if (quote.amounts.hasCustomOverride) {
    dom.customOverrideRow.classList.remove('hidden');
    const adj = quote.amounts.customAdjustment;
    dom.customOverrideAdjDisplay.textContent = `${adj >= 0 ? '+' : '-'}${formatRM(Math.abs(adj))}`;
    dom.grandTotalLabel.textContent = 'Custom Agreed Total (MYR)';
  } else {
    dom.customOverrideRow.classList.add('hidden');
    dom.grandTotalLabel.textContent = 'Grand Total (MYR)';
  }

  dom.customPriceInputWrap.classList.toggle('active', Boolean(calcState.customPriceEnabled));
  dom.customPriceOverrideInput.disabled = !calcState.customPriceEnabled;

  if (!isColdRoomMode) {
    updateInteractiveMap(quote);
  }
}

// ==================== UNIFIED PRICE LIST TAB (LINKED TO WHOLE APP) ====================
function formatTanpaSstCompact(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const n = Number(val);
  return `RM${n.toLocaleString('en-MY', {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDenganSst(val, sstPct = 6) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const withTax = Number(val) * (1 + sanitizePositive(sstPct) / 100);
  return `RM${withTax.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getFilteredZoneRows() {
  const allRows = getAllZoneRateRows(rateCard.zoneOverrides || []);
  const q = zoneSearchQuery.trim().toLowerCase();
  const state = zoneStateFilter;
  return allRows.filter((row) => {
    if (state !== 'ALL' && row.state !== state) return false;
    if (!q) return true;
    return (
      row.city.toLowerCase().includes(q) ||
      row.state.toLowerCase().includes(q) ||
      row.postcode.includes(q)
    );
  });
}

function isPriceListEditable() {
  return Boolean(priceListEditMode && getUserPermissions(getEffectiveUser()).canEditRates);
}

function syncPriceListEditButton() {
  if (!dom.priceListEditRatesBtn) return;
  const editable = isPriceListEditable();
  dom.priceListEditRatesBtn.classList.toggle('active', editable);
  dom.priceListEditRatesBtn.textContent = editable ? '✓ Done Editing' : '✏️ Edit Prices';
}

function upsertZoneRateOverride(entry) {
  const postcode = String(entry.postcode || '').trim().padStart(5, '0');
  const city = String(entry.city || '').trim().toUpperCase();
  const state = String(entry.state || '').trim().toUpperCase();
  if (!/^\d{5}$/.test(postcode) || !city || !state) return false;
  if (!Array.isArray(rateCard.zoneOverrides)) rateCard.zoneOverrides = [];

  const idx = rateCard.zoneOverrides.findIndex(
    (o) =>
      String(o.postcode).padStart(5, '0') === postcode &&
      String(o.city || '').toUpperCase() === city
  );
  const normalized = {
    postcode,
    city,
    state,
    price1t: entry.price1t === null || entry.price1t === '' ? null : sanitizePositive(entry.price1t),
    price3t: entry.price3t === null || entry.price3t === '' ? null : sanitizePositive(entry.price3t),
    price5t: entry.price5t === null || entry.price5t === '' ? null : sanitizePositive(entry.price5t),
    notCovered: Boolean(entry.notCovered),
  };
  if (idx >= 0) {
    rateCard.zoneOverrides[idx] = normalized;
  } else {
    rateCard.zoneOverrides.unshift(normalized);
  }
  return true;
}

function removeZoneRateOverride(postcode, city) {
  if (!Array.isArray(rateCard.zoneOverrides)) return;
  const pc = String(postcode).padStart(5, '0');
  const c = String(city || '').toUpperCase();
  rateCard.zoneOverrides = rateCard.zoneOverrides.filter(
    (o) => !(String(o.postcode).padStart(5, '0') === pc && String(o.city || '').toUpperCase() === c)
  );
}

function renderZoneRateTableContent() {
  const tbody = document.getElementById('zoneRateTableBody');
  const paginationEl = document.getElementById('zonePaginationBar');
  if (!tbody || !paginationEl) return;

  const editable = isPriceListEditable();
  const sstPct = sanitizePositive(rateCard.rules?.sstPercent ?? 6);
  const filtered = getFilteredZoneRows();
  const visible = filtered.slice(0, zoneRowLimit);
  const priceKey =
    zoneSelectedTonne === '5ton'
      ? 'price5t'
      : zoneSelectedTonne === '3ton'
      ? 'price3t'
      : 'price1t';

  if (visible.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">
          Tiada rekod dijumpai untuk "<strong>${escapeHtml(zoneSearchQuery)}</strong>". Cuba cari bandar, negeri atau poskod 5-digit lain.
        </td>
      </tr>
    `;
  } else {
    tbody.innerHTML = visible
      .map((row) => {
        const price = row[priceKey];
        const isNotCovered = row.notCovered || price === null;
        const rowKey = `${row.postcode}|${row.city}`;

        const tanpaSstCell = editable
          ? isNotCovered
            ? `<span class="not-covered-pill">Not Covered</span>`
            : `<div class="pl-rm-input-wrap">
                 <span>RM</span>
                 <input
                   type="number"
                   class="pl-inline-num"
                   min="0"
                   step="10"
                   value="${price ?? ''}"
                   data-pl-zone-price="${escapeHtml(rowKey)}"
                   data-z-pc="${escapeHtml(row.postcode)}"
                   data-z-city="${escapeHtml(row.city)}"
                   data-z-state="${escapeHtml(row.state)}"
                   data-z-p1="${row.price1t ?? ''}"
                   data-z-p3="${row.price3t ?? ''}"
                   data-z-p5="${row.price5t ?? ''}"
                   aria-label="Tanpa SST price for ${escapeHtml(row.city)} ${escapeHtml(row.postcode)}"
                 />
               </div>`
          : isNotCovered
          ? '<span class="not-covered-pill">Not Covered</span>'
          : escapeHtml(formatTanpaSstCompact(price));

        const actionCell = editable
          ? `<div class="pl-row-actions">
               <button
                 type="button"
                 class="pl-mini-btn ${isNotCovered ? '' : 'danger'}"
                 data-pl-zone-toggle-cover="1"
                 data-z-pc="${escapeHtml(row.postcode)}"
                 data-z-city="${escapeHtml(row.city)}"
                 data-z-state="${escapeHtml(row.state)}"
                 data-z-p1="${row.price1t ?? ''}"
                 data-z-p3="${row.price3t ?? ''}"
                 data-z-p5="${row.price5t ?? ''}"
                 data-z-nc="${isNotCovered ? '1' : '0'}"
               >${isNotCovered ? 'Enable' : 'N/A'}</button>
               ${
                 row.isOverride
                   ? `<button type="button" class="pl-mini-btn" data-pl-zone-reset="1" data-z-pc="${escapeHtml(row.postcode)}" data-z-city="${escapeHtml(row.city)}" title="Restore default Excel price">Reset</button>`
                   : ''
               }
             </div>`
          : isNotCovered
          ? ''
          : `<button type="button" class="pl-quote-btn" data-quick-quote="zone" data-zone-city="${escapeHtml(row.city)}" data-zone-state="${escapeHtml(row.state)}" data-zone-postcode="${escapeHtml(row.postcode)}" data-zone-tonne="${escapeHtml(zoneSelectedTonne)}">Quote →</button>`;

        return `
          <tr>
            <td>
              <strong>${escapeHtml(row.city)}</strong>
              ${row.isOverride ? '<span class="zone-override-pill">Edited</span>' : ''}
            </td>
            <td>${escapeHtml(row.state)}</td>
            <td class="tabular">${escapeHtml(row.postcode)}</td>
            <td class="num">${tanpaSstCell}</td>
            <td class="num" data-pl-zone-sst="${escapeHtml(rowKey)}">
              ${
                isNotCovered
                  ? '—'
                  : `<strong>${escapeHtml(formatDenganSst(price, sstPct))}</strong>`
              }
            </td>
            <td style="text-align:right;">${actionCell}</td>
          </tr>
        `;
      })
      .join('');
  }

  const remaining = filtered.length - visible.length;
  paginationEl.innerHTML = `
    <span>Showing <strong>${visible.length.toLocaleString()}</strong> of <strong>${filtered.length.toLocaleString()}</strong> postcodes</span>
    <div style="display:flex;gap:8px;">
      ${
        remaining > 0
          ? `<button type="button" class="btn-ghost-sm" id="zoneLoadMoreBtn">Load +100 more</button>
             <button type="button" class="btn-ghost-sm" id="zoneShowAllBtn">Show all (${filtered.length.toLocaleString()})</button>`
          : ''
      }
    </div>
  `;
}

function buildPriceListWhatsAppText() {
  const co = rateCard.company;
  const cRules = rateCard.containerRules || {};
  const minMos = cRules.minRentalMonths ?? 6;
  const billingSuffix = cRules.rentalBillingMode === 'per-term' ? `/ ${minMos} mos` : '/ month';
  const sstPct = sanitizePositive(rateCard.rules?.sstPercent ?? 6);
  const coldRoomItems =
    Array.isArray(rateCard.coldRoomItems) && rateCard.coldRoomItems.length > 0
      ? rateCard.coldRoomItems
      : DEFAULT_COLD_ROOM_ITEMS;

  const lines = [
    `*${co.name || 'ColdTruck Express'} — Official Price List (MYR)*`,
    '',
    `*Cold Truck Fixed Zone Rates (Shah Alam ↔ Peninsular Malaysia)*`,
    `• 1 Tonne, 3 Tonne & 5 Tonne covering 2,200+ postcodes`,
    `• Check live postcode rates at: ${PUBLIC_APP_URL}`,
    '',
    `*Cold Room Rental & Handling (Tanpa SST / +${sstPct}% SST)*`,
    ...coldRoomItems.map(
      (item) => `• ${item.name}: ${formatRM(item.price)} / ${item.unit}`
    ),
    '',
    `*Container Rental (Minimum ${minMos} months)*`,
    ...(rateCard.containers || []).map(
      (c) => `• ${c.name}: ${formatRM(c.rentalPrice)} ${billingSuffix}`
    ),
    `• Transport (Klang Valley — Delivery & Pickup): ${formatRM(rateCard.containers?.[0]?.kvTransportFee ?? cRules.kvTransportFee ?? 5000)}`,
    `• Outstation Extra: ${formatRM(cRules.outstationPerKmRate ?? 8.5)}/km (beyond ${cRules.kvIncludedKm ?? 50} km)`,
    '',
    `*Container Purchase*`,
    ...(rateCard.containers || []).map(
      (c) => `• ${c.name}: ${formatRM(c.purchasePrice)}`
    ),
    '',
    `*Lorry Delivery Distance Rates (MYR / km)*`,
    ...(rateCard.vehicles || []).map(
      (v) => `• ${v.name}: Base ${formatRM(v.baseRate)} (incl. ${v.includedKm} km) + ${formatRM(v.perKmRate)}/km`
    ),
  ];
  if (co.phone) {
    lines.push('', `Contact / WhatsApp: ${co.phone}`);
  }
  return lines.join('\n');
}

function renderPriceListTab() {
  const editable = isPriceListEditable();
  syncPriceListEditButton();

  const co = rateCard.company;
  const cRules = rateCard.containerRules || {};
  const minMos = cRules.minRentalMonths ?? 6;
  const billingTag = cRules.rentalBillingMode === 'per-term' ? `per ${minMos}-mo term` : 'per month';
  const sstPct = sanitizePositive(rateCard.rules?.sstPercent ?? 6);
  const containers = rateCard.containers || [];
  const vehicles = rateCard.vehicles || [];
  const services = rateCard.services || [];
  const coldRoomItems =
    Array.isArray(rateCard.coldRoomItems) && rateCard.coldRoomItems.length > 0
      ? rateCard.coldRoomItems
      : DEFAULT_COLD_ROOM_ITEMS;
  const allZoneRows = getAllZoneRateRows(rateCard.zoneOverrides || []);
  const allStates = getZoneStates(rateCard.zoneOverrides || []);

  dom.priceListCompanyTitle.textContent = `${co.name || 'ColdTruck Express'} — Official Price List (MYR)`;

  const editBannerHtml = editable
    ? `<div class="pl-edit-banner">
         <span><strong>✏️ Edit Mode Active:</strong> Edit any price directly below — auto-saves to Supabase Cloud and updates the Calculator immediately.</span>
         <button type="button" class="btn-ghost-sm" data-pl-exit-edit="1">✓ Done Editing</button>
       </div>`
    : '';

  const subTabsHtml = `
    ${editBannerHtml}
    <div class="pl-subtabs" role="tablist" aria-label="Price list categories">
      <button type="button" class="pl-subtab-btn ${priceListSubTab === 'coldtruck' ? 'active' : ''}" data-pl-subtab="coldtruck">
        <span>🚛 Cold Truck (Poskod / Zone)</span>
        <span class="pl-subtab-count">${allZoneRows.length.toLocaleString()}</span>
      </button>
      <button type="button" class="pl-subtab-btn ${priceListSubTab === 'coldroom' ? 'active' : ''}" data-pl-subtab="coldroom">
        <span>❄️ Cold Room Rental</span>
        <span class="pl-subtab-count">${coldRoomItems.length}</span>
      </button>
      <button type="button" class="pl-subtab-btn ${priceListSubTab === 'container' ? 'active' : ''}" data-pl-subtab="container">
        <span>📦 Container Rental &amp; Purchase</span>
        <span class="pl-subtab-count">${containers.length}</span>
      </button>
      <button type="button" class="pl-subtab-btn ${priceListSubTab === 'distance' ? 'active' : ''}" data-pl-subtab="distance">
        <span>📏 Distance (RM/km) &amp; Add-Ons</span>
      </button>
    </div>
  `;

  let bodyHtml = '';

  if (priceListSubTab === 'coldtruck') {
    const addZoneBarHtml = editable
      ? `<div class="pl-add-zone-bar">
           <label class="field">
             <span>Poskod</span>
             <input type="text" id="plNewZonePc" maxlength="5" placeholder="e.g. 40150" />
           </label>
           <label class="field">
             <span>Bandar</span>
             <input type="text" id="plNewZoneCity" placeholder="e.g. SHAH ALAM" />
           </label>
           <label class="field">
             <span>Negeri</span>
             <input type="text" id="plNewZoneState" placeholder="e.g. SELANGOR" />
           </label>
           <label class="field">
             <span>1T (RM)</span>
             <input type="number" id="plNewZoneP1" min="0" step="10" placeholder="450" />
           </label>
           <label class="field">
             <span>3T (RM)</span>
             <input type="number" id="plNewZoneP3" min="0" step="10" placeholder="550" />
           </label>
           <label class="field">
             <span>5T (RM)</span>
             <input type="number" id="plNewZoneP5" min="0" step="10" placeholder="650" />
           </label>
           <button type="button" class="btn-lala-primary sm" id="plAddZoneBtn">+ Add Poskod</button>
         </div>`
      : '';

    bodyHtml = `
      <div class="card">
        <div class="zone-toolbar">
          <div class="zone-tonne-tabs" role="tablist" aria-label="Lorry tonnage">
            <button type="button" class="zone-tonne-tab ${zoneSelectedTonne === '1ton' ? 'active' : ''}" data-zone-tonne-tab="1ton">1 tonne</button>
            <button type="button" class="zone-tonne-tab ${zoneSelectedTonne === '3ton' ? 'active' : ''}" data-zone-tonne-tab="3ton">3 tonne</button>
            <button type="button" class="zone-tonne-tab ${zoneSelectedTonne === '5ton' ? 'active' : ''}" data-zone-tonne-tab="5ton">5 tonne</button>
          </div>
          <div class="zone-filters-row">
            <select id="zoneStateFilterSelect" class="zone-state-select" aria-label="Filter by Negeri">
              <option value="ALL" ${zoneStateFilter === 'ALL' ? 'selected' : ''}>Semua Negeri (${allStates.length})</option>
              ${allStates
                .map(
                  (st) =>
                    `<option value="${escapeHtml(st)}" ${zoneStateFilter === st ? 'selected' : ''}>${escapeHtml(st)}</option>`
                )
                .join('')}
            </select>
            <input
              type="search"
              id="zoneSearchInput"
              class="zone-search-input"
              value="${escapeHtml(zoneSearchQuery)}"
              placeholder="Cari Bandar, Negeri atau Poskod (cth: 81930, Batu Pahat)…"
              aria-label="Search Bandar, Negeri, or Poskod"
            />
          </div>
        </div>

        ${addZoneBarHtml}

        <div class="zone-origin-banner">
          <span>📍 <strong>Shah Alam Round-Trip Rates:</strong> All prices are calculated from Shah Alam to destination and back to Shah Alam.</span>
          <span>${editable ? 'Type directly in Tanpa SST to update price · Switch 1T/3T/5T tab to edit each lorry size' : `SST ${sstPct}% auto-calculated · Click <strong>Quote →</strong> to calculate with add-ons`}</span>
        </div>

        <div class="table-scroll">
          <table class="zone-table">
            <thead>
              <tr>
                <th>Bandar</th>
                <th>Negeri</th>
                <th>Poskod</th>
                <th class="num">Tanpa SST</th>
                <th class="num">Dengan SST ${sstPct}%</th>
                <th class="num"></th>
              </tr>
            </thead>
            <tbody id="zoneRateTableBody"></tbody>
          </table>
        </div>

        <div id="zonePaginationBar" class="zone-pagination-bar"></div>
      </div>
    `;
  } else if (priceListSubTab === 'coldroom') {
    bodyHtml = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>❄️ Cold Room Rental &amp; Warehouse Handling Rates</h2>
            <p class="card-desc">Frozen storage (Min 5 Pallets, min 14 days · Pallet size 1.2m × 1.0m × 1.5m, Max 1,000 kg) &amp; full cold-room handling services.</p>
          </div>
          <div class="header-actions">
            ${editable ? `<button type="button" class="btn-lala-primary sm" data-pl-add-cr="1">+ Add Item</button>` : ''}
            <button type="button" class="btn-ghost-sm" data-quick-quote="coldroom">Quote Cold Room →</button>
          </div>
        </div>

        <div class="table-scroll">
          <table class="zone-table">
            <thead>
              <tr>
                <th style="width:40px;">#</th>
                <th>Item / Service</th>
                <th>Unit</th>
                <th class="num">Tanpa SST</th>
                <th class="num">Dengan SST ${sstPct}%</th>
                ${editable ? '<th style="width:44px;"></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${coldRoomItems
                .map((item, idx) =>
                  editable
                    ? `
                <tr>
                  <td class="tabular" style="color:var(--ink-muted);">${idx + 1}</td>
                  <td>
                    <input type="text" class="pl-inline-input" data-pl-cr-idx="${idx}" data-pl-cr-field="name" value="${escapeHtml(item.name)}" aria-label="Cold room item name" />
                    <input type="text" class="pl-inline-input" style="margin-top:4px;font-size:0.74rem;color:var(--ink-muted);" data-pl-cr-idx="${idx}" data-pl-cr-field="note" value="${escapeHtml(item.note || '')}" placeholder="Optional note / minimum..." aria-label="Note" />
                  </td>
                  <td style="width:140px;">
                    <input type="text" class="pl-inline-input" data-pl-cr-idx="${idx}" data-pl-cr-field="unit" value="${escapeHtml(item.unit || '')}" aria-label="Unit" />
                  </td>
                  <td class="num" style="width:130px;">
                    <div class="pl-rm-input-wrap">
                      <span>RM</span>
                      <input type="number" class="pl-inline-num" min="0" step="0.5" data-pl-cr-idx="${idx}" data-pl-cr-field="price" value="${item.price}" aria-label="Tanpa SST RM" />
                    </div>
                  </td>
                  <td class="num" data-pl-cr-sst="${idx}"><strong>${formatDenganSst(item.price, sstPct)}</strong></td>
                  <td style="text-align:right;">
                    <button type="button" class="pl-mini-btn danger" data-pl-cr-del="${idx}" title="Delete item" ${item.isStorage ? 'disabled' : ''}>✕</button>
                  </td>
                </tr>
              `
                    : `
                <tr>
                  <td class="tabular" style="color:var(--ink-muted);">${idx + 1}</td>
                  <td>
                    <strong>${escapeHtml(item.name)}</strong>
                    ${item.note ? `<span class="pl-sub">${escapeHtml(item.note)}</span>` : ''}
                  </td>
                  <td>${escapeHtml(item.unit)}</td>
                  <td class="num">${formatRM(item.price)}</td>
                  <td class="num"><strong>${formatDenganSst(item.price, sstPct)}</strong></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (priceListSubTab === 'container') {
    bodyHtml = editable
      ? `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>📦 Edit Container Rental &amp; Purchase Prices</h2>
            <p class="card-desc">Update 20ft / 40ft rental, purchase, and Klang Valley transport prices directly.</p>
          </div>
          <button type="button" class="btn-lala-primary sm" data-pl-add-container="1">+ Add Container Size</button>
        </div>
        <div class="table-scroll">
          <table class="zone-table">
            <thead>
              <tr>
                <th>Container Item</th>
                <th>Dimensions</th>
                <th class="num">Rental (RM)</th>
                <th class="num">Purchase (RM)</th>
                <th class="num">KV Delivery &amp; Pickup (RM)</th>
                <th style="width:44px;"></th>
              </tr>
            </thead>
            <tbody>
              ${containers
                .map(
                  (c, idx) => `
                <tr>
                  <td><input type="text" class="pl-inline-input" data-pl-c-idx="${idx}" data-pl-c-field="name" value="${escapeHtml(c.name)}" /></td>
                  <td><input type="text" class="pl-inline-input" data-pl-c-idx="${idx}" data-pl-c-field="dimensions" value="${escapeHtml(c.dimensions || '')}" /></td>
                  <td class="num"><div class="pl-rm-input-wrap"><span>RM</span><input type="number" class="pl-inline-num" min="0" step="50" data-pl-c-idx="${idx}" data-pl-c-field="rentalPrice" value="${c.rentalPrice}" /></div></td>
                  <td class="num"><div class="pl-rm-input-wrap"><span>RM</span><input type="number" class="pl-inline-num" min="0" step="500" data-pl-c-idx="${idx}" data-pl-c-field="purchasePrice" value="${c.purchasePrice}" /></div></td>
                  <td class="num"><div class="pl-rm-input-wrap"><span>RM</span><input type="number" class="pl-inline-num" min="0" step="100" data-pl-c-idx="${idx}" data-pl-c-field="kvTransportFee" value="${c.kvTransportFee ?? 5000}" /></div></td>
                  <td style="text-align:right;"><button type="button" class="pl-mini-btn danger" data-pl-c-del="${idx}" ${containers.length <= 1 ? 'disabled' : ''}>✕</button></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div class="container-rules-strip" style="margin-top:12px;">
          <label class="field">
            <span>Min Rental (Months)</span>
            <input type="number" min="1" step="1" data-pl-crule="minRentalMonths" value="${cRules.minRentalMonths ?? 6}" />
          </label>
          <label class="field">
            <span>Klang Valley Radius (km)</span>
            <input type="number" min="0" step="5" data-pl-crule="kvIncludedKm" value="${cRules.kvIncludedKm ?? 50}" />
          </label>
          <label class="field">
            <span>Outstation Extra (RM / km)</span>
            <input type="number" min="0" step="0.5" data-pl-crule="outstationPerKmRate" value="${cRules.outstationPerKmRate ?? 8.5}" />
          </label>
        </div>
      </div>
    `
      : `
      <div class="pricelist-grid-2">
        <!-- Container Rental -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2>Container Rental</h2>
              <p class="card-desc">Minimum ${minMos} months · Delivery &amp; Pickup available across Malaysia</p>
            </div>
          </div>
          <table class="pl-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Price (MYR)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${containers
                .map(
                  (c) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(c.name)}</strong>
                    <span class="pl-sub">${escapeHtml(c.dimensions || '')}</span>
                  </td>
                  <td class="pl-price">
                    ${formatRM(c.rentalPrice)}
                    <span class="pl-sub">${escapeHtml(billingTag)} · min ${minMos} mos · +SST: ${formatDenganSst(c.rentalPrice, sstPct)}</span>
                  </td>
                  <td style="text-align:right;">
                    <button type="button" class="pl-quote-btn" data-quick-quote="container-rental" data-item-id="${escapeHtml(c.id)}">Quote →</button>
                  </td>
                </tr>
              `
                )
                .join('')}
              <tr class="pl-highlight-row">
                <td>
                  <strong>Transport (Klang Valley)</strong>
                  <span class="pl-sub">Delivery and Pickup · Outstation +${formatRM(cRules.outstationPerKmRate ?? 8.5)}/km beyond ${cRules.kvIncludedKm ?? 50} km</span>
                </td>
                <td class="pl-price">${formatRM(containers[0]?.kvTransportFee ?? cRules.kvTransportFee ?? 5000)}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Container Purchase -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2>Container Purchase</h2>
              <p class="card-desc">Outright purchase prices · Klang Valley or Outstation delivery</p>
            </div>
          </div>
          <table class="pl-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Purchase Price (MYR)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${containers
                .map(
                  (c) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(c.name)}</strong>
                    <span class="pl-sub">${escapeHtml(c.dimensions || '')}</span>
                  </td>
                  <td class="pl-price">
                    ${formatRM(c.purchasePrice)}
                    <span class="pl-sub">+SST ${sstPct}%: ${formatDenganSst(c.purchasePrice, sstPct)}</span>
                  </td>
                  <td style="text-align:right;">
                    <button type="button" class="pl-quote-btn" data-quick-quote="container-purchase" data-item-id="${escapeHtml(c.id)}">Quote →</button>
                  </td>
                </tr>
              `
                )
                .join('')}
              <tr class="pl-highlight-row">
                <td>
                  <strong>Delivery &amp; Placement (Klang Valley)</strong>
                  <span class="pl-sub">Self-collect option also available (RM 0)</span>
                </td>
                <td class="pl-price">${formatRM(containers[0]?.kvTransportFee ?? cRules.kvTransportFee ?? 5000)}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    bodyHtml = `
      <!-- Lorry Delivery Rates -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Lorry Delivery Rates (Distance-Based RM/km)</h2>
            <p class="card-desc">Used for custom routes, non-Shah Alam origins, 10-Ton lorries, or when Distance mode is selected.</p>
          </div>
          ${editable ? `<button type="button" class="btn-lala-primary sm" data-pl-add-vehicle="1">+ Add Lorry Size</button>` : ''}
        </div>
        <div class="table-scroll">
          <table class="pl-table">
            <thead>
              <tr>
                <th>Lorry Size</th>
                <th>Capacity</th>
                <th>Base Fare</th>
                ${editable ? '<th>Free km</th>' : ''}
                <th>Price / km</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${vehicles
                .map((v, idx) =>
                  editable
                    ? `
                <tr>
                  <td><input type="text" class="pl-inline-input" data-pl-v-idx="${idx}" data-pl-v-field="name" value="${escapeHtml(v.name)}" /></td>
                  <td style="font-size:0.78rem;color:var(--ink-muted);">${(v.maxWeightKg / 1000).toFixed(0)}T · ${v.maxPallets} pallets</td>
                  <td><div class="pl-rm-input-wrap"><span>RM</span><input type="number" class="pl-inline-num" min="0" step="10" data-pl-v-idx="${idx}" data-pl-v-field="baseRate" value="${v.baseRate}" /></div></td>
                  <td><input type="number" class="pl-inline-num" style="width:72px;" min="0" step="1" data-pl-v-idx="${idx}" data-pl-v-field="includedKm" value="${v.includedKm}" /></td>
                  <td><div class="pl-rm-input-wrap"><span>RM</span><input type="number" class="pl-inline-num" min="0" step="0.1" data-pl-v-idx="${idx}" data-pl-v-field="perKmRate" value="${v.perKmRate}" /></div></td>
                  <td style="text-align:right;"><button type="button" class="pl-mini-btn danger" data-pl-v-del="${idx}" ${vehicles.length <= 1 ? 'disabled' : ''}>✕</button></td>
                </tr>
              `
                    : `
                <tr>
                  <td>
                    <strong>${escapeHtml(v.name)}</strong>
                    <span class="pl-sub">${escapeHtml(v.subtitle || '')}</span>
                  </td>
                  <td>${(v.maxWeightKg / 1000).toFixed(0)}T (${v.maxWeightKg.toLocaleString()} kg) · ${v.maxPallets} pallets</td>
                  <td class="pl-price">
                    ${formatRM(v.baseRate)}
                    <span class="pl-sub">Includes first ${v.includedKm} km</span>
                  </td>
                  <td class="pl-price">${formatRM(v.perKmRate)} / km</td>
                  <td style="text-align:right;">
                    <button type="button" class="pl-quote-btn" data-quick-quote="lorry" data-item-id="${escapeHtml(v.id)}">Quote →</button>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Manpower, Extra Drops & Add-On Services -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Manpower, Multi-Drop &amp; Additional Services</h2>
            <p class="card-desc">Live add-on pricing linked with the Calculator and Rate Card.</p>
          </div>
          ${editable ? `<button type="button" class="btn-ghost-sm" data-pl-goto-services="1">Manage options in Rate Card →</button>` : ''}
        </div>
        <div class="pl-addons-grid">
          <div class="pl-addon-card">
            <div>
              <strong>Extra Drop Point</strong>
              <small>Multi-drop delivery (Grab-style)</small>
            </div>
            ${
              editable
                ? `<div class="pl-rm-input-wrap"><span>RM</span><input type="number" class="pl-inline-num" min="0" step="5" data-pl-rule="extraStopFee" value="${rateCard.rules.extraStopFee}" /></div>`
                : `<span class="pl-price">${formatRM(rateCard.rules.extraStopFee)}/drop</span>`
            }
          </div>
          ${services
            .map((s, idx) => {
              const tag =
                s.chargeType === 'percent'
                  ? `+${s.rate}%`
                  : s.chargeType === 'stepper'
                  ? `${formatRM(s.rate)}/${s.unit || 'unit'}`
                  : formatRM(s.rate);
              return `
                <div class="pl-addon-card">
                  <div>
                    <strong>${escapeHtml(s.name)}</strong>
                    <small>${escapeHtml(s.description || '')}</small>
                  </div>
                  ${
                    editable
                      ? `<div class="pl-rm-input-wrap"><span>${s.chargeType === 'percent' ? '%' : 'RM'}</span><input type="number" class="pl-inline-num" min="0" step="${s.chargeType === 'percent' ? '1' : '5'}" data-pl-svc-idx="${idx}" value="${s.rate}" /></div>`
                      : `<span class="pl-price">${escapeHtml(tag)}</span>`
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- Trip, Round-Trip, Speed & Tax Rules -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Trip, Round-Trip, Urgency &amp; Tax Rules</h2>
            <p class="card-desc">All active surcharge &amp; discount rules linked to the Calculator.</p>
          </div>
        </div>
        <div class="pl-addons-grid">
          ${[
            { key: 'returnEmptyPercent', title: 'Round-Trip (Return Empty)', sub: 'Return leg distance rate', suffix: '% of km fare' },
            { key: 'returnLoadedPercent', title: 'Round-Trip (Backload)', sub: 'Return leg with cargo', suffix: '% of km fare' },
            { key: 'expressSurchargePercent', title: 'Express / Same-Day', sub: 'Priority dispatch surcharge', prefix: '+', suffix: '%' },
            { key: 'urgentNightSurchargePercent', title: 'Night Urgent', sub: 'After-hours direct dispatch', prefix: '+', suffix: '%' },
            { key: 'fuelSurchargePercent', title: 'Fuel Surcharge', sub: 'Optional distance fuel fee', prefix: '+', suffix: '%' },
            { key: 'sstPercent', title: 'Service Tax / SST', sub: 'Applied on freight & rental', suffix: '%' },
          ]
            .map(
              (r) => `
            <div class="pl-addon-card">
              <div><strong>${r.title}</strong><small>${r.sub}</small></div>
              ${
                editable
                  ? `<div class="pl-rm-input-wrap"><input type="number" class="pl-inline-num" style="width:74px;" min="0" step="0.5" data-pl-rule="${r.key}" value="${rateCard.rules[r.key] ?? 0}" /><span>%</span></div>`
                  : `<span class="pl-price">${r.prefix || ''}${rateCard.rules[r.key] ?? 0}${r.suffix}</span>`
              }
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  dom.priceListContent.innerHTML = subTabsHtml + bodyHtml;

  if (priceListSubTab === 'coldtruck') {
    renderZoneRateTableContent();
  }
}

// ==================== RATE CARD TAB RENDERERS ====================
function renderRateCardTab() {
  dom.rateCardVehiclesBody.innerHTML = rateCard.vehicles
    .map(
      (v, idx) => `
      <tr>
        <td><input type="text" data-v-idx="${idx}" data-v-field="name" value="${escapeHtml(v.name)}" aria-label="Lorry size name" /></td>
        <td><input type="number" min="0" step="10" data-v-idx="${idx}" data-v-field="baseRate" value="${v.baseRate}" aria-label="Base fare RM" /></td>
        <td><input type="number" min="0" step="1" data-v-idx="${idx}" data-v-field="includedKm" value="${v.includedKm}" aria-label="Included free km" /></td>
        <td><input type="number" class="highlight-rate" min="0" step="0.1" data-v-idx="${idx}" data-v-field="perKmRate" value="${v.perKmRate}" aria-label="Price per km RM" /></td>
        <td><input type="number" min="100" step="100" data-v-idx="${idx}" data-v-field="maxWeightKg" value="${v.maxWeightKg}" aria-label="Max weight kg" /></td>
        <td><input type="number" min="1" step="1" data-v-idx="${idx}" data-v-field="maxPallets" value="${v.maxPallets}" aria-label="Max pallets" /></td>
        <td><input type="number" min="0" step="1" data-v-idx="${idx}" data-v-field="overweightPer100Kg" value="${v.overweightPer100Kg}" aria-label="Overweight fee" /></td>
        <td><input type="number" min="0" step="5" data-v-idx="${idx}" data-v-field="extraPalletFee" value="${v.extraPalletFee}" aria-label="Extra pallet fee" /></td>
        <td><button type="button" class="icon-btn danger" data-v-delete="${idx}" title="Delete lorry size" ${rateCard.vehicles.length <= 1 ? 'disabled' : ''}>✕</button></td>
      </tr>
    `
    )
    .join('');

  dom.ruleInputs.forEach((input) => {
    input.value = rateCard.rules[input.dataset.rule] ?? 0;
  });

  dom.companyInputs.forEach((input) => {
    input.value = rateCard.company[input.dataset.company] ?? '';
  });

  renderRateCardColdRoom();
  renderZoneOverrides();
  renderRateCardContainers();
  renderRateCardServices();
}

function renderRateCardColdRoom() {
  if (!dom.rateCardColdRoomBody) return;
  const items = Array.isArray(rateCard.coldRoomItems) ? rateCard.coldRoomItems : [];
  dom.rateCardColdRoomBody.innerHTML = items
    .map(
      (item, idx) => `
      <tr>
        <td><input type="text" data-cr-idx="${idx}" data-cr-field="name" value="${escapeHtml(item.name)}" aria-label="Cold room item name" /></td>
        <td><input type="text" data-cr-idx="${idx}" data-cr-field="unit" value="${escapeHtml(item.unit || '')}" aria-label="Unit" /></td>
        <td><input type="number" class="highlight-rate" min="0" step="0.5" data-cr-idx="${idx}" data-cr-field="price" value="${item.price}" aria-label="Price RM" /></td>
        <td><input type="text" data-cr-idx="${idx}" data-cr-field="note" value="${escapeHtml(item.note || '')}" placeholder="Optional note" aria-label="Note" /></td>
        <td><button type="button" class="icon-btn danger" data-cr-delete="${idx}" title="Remove item" ${item.isStorage ? 'disabled' : ''}>✕</button></td>
      </tr>
    `
    )
    .join('');
}

function renderZoneOverrides() {
  if (!dom.zoneOverridesList) return;
  const overrides = Array.isArray(rateCard.zoneOverrides) ? rateCard.zoneOverrides : [];
  if (overrides.length === 0) {
    dom.zoneOverridesList.innerHTML = `<span style="font-size:0.78rem;color:var(--ink-muted);">No custom postcode overrides yet — using official 2,200+ Shah Alam zone prices.</span>`;
    return;
  }
  dom.zoneOverridesList.innerHTML = overrides
    .map(
      (ov, idx) => `
      <div class="zone-ov-chip">
        <strong>${escapeHtml(ov.postcode)} · ${escapeHtml(ov.city)}</strong>
        <span>(${escapeHtml(ov.state)})</span>
        <span class="tabular">1T RM ${ov.price1t ?? '—'} · 3T RM ${ov.price3t ?? '—'} · 5T RM ${ov.price5t ?? '—'}</span>
        <button type="button" class="stop-del-btn" data-zone-ov-del="${idx}" title="Remove override">✕</button>
      </div>
    `
    )
    .join('');
}

function renderRateCardContainers() {
  const containers = Array.isArray(rateCard.containers) ? rateCard.containers : [];
  dom.rateCardContainersBody.innerHTML = containers
    .map(
      (c, idx) => `
      <tr>
        <td><input type="text" data-c-idx="${idx}" data-c-field="name" value="${escapeHtml(c.name)}" aria-label="Container name" /></td>
        <td><input type="text" data-c-idx="${idx}" data-c-field="dimensions" value="${escapeHtml(c.dimensions || '')}" aria-label="Container dimensions" /></td>
        <td><input type="number" class="highlight-rate" min="0" step="50" data-c-idx="${idx}" data-c-field="rentalPrice" value="${c.rentalPrice}" aria-label="Rental price RM" /></td>
        <td><input type="number" min="0" step="500" data-c-idx="${idx}" data-c-field="purchasePrice" value="${c.purchasePrice}" aria-label="Purchase price RM" /></td>
        <td><input type="number" min="0" step="100" data-c-idx="${idx}" data-c-field="kvTransportFee" value="${c.kvTransportFee ?? 5000}" aria-label="Klang Valley transport RM" /></td>
        <td><button type="button" class="icon-btn danger" data-c-delete="${idx}" title="Remove container" ${containers.length <= 1 ? 'disabled' : ''}>✕</button></td>
      </tr>
    `
    )
    .join('');

  const cRules = rateCard.containerRules || {};
  dom.containerRuleInputs.forEach((input) => {
    input.value = cRules[input.dataset.crule] ?? '';
  });
}

function renderRateCardServices() {
  const services = Array.isArray(rateCard.services) ? rateCard.services : [];

  if (services.length === 0) {
    dom.rateCardServicesBody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;color:var(--ink-muted);padding:18px;">
          No add-on options yet — click a suggested option above or "+ Add Custom Option".
        </td>
      </tr>
    `;
  } else {
    dom.rateCardServicesBody.innerHTML = services
      .map(
        (svc, idx) => `
        <tr>
          <td><input type="text" data-s-idx="${idx}" data-s-field="name" value="${escapeHtml(svc.name)}" placeholder="Service name" aria-label="Service name" /></td>
          <td><input type="text" data-s-idx="${idx}" data-s-field="description" value="${escapeHtml(svc.description || '')}" placeholder="Short note" aria-label="Service description" /></td>
          <td>
            <select data-s-idx="${idx}" data-s-field="chargeType" aria-label="Pricing mode">
              <option value="flat" ${svc.chargeType === 'flat' ? 'selected' : ''}>Flat RM (Toggle)</option>
              <option value="stepper" ${svc.chargeType === 'stepper' ? 'selected' : ''}>Per Qty / Unit (Stepper)</option>
              <option value="percent" ${svc.chargeType === 'percent' ? 'selected' : ''}>% of Transport (Toggle)</option>
            </select>
          </td>
          <td><input type="number" class="highlight-rate" min="0" step="${svc.chargeType === 'percent' ? '1' : '5'}" data-s-idx="${idx}" data-s-field="rate" value="${svc.rate}" aria-label="Service rate" /></td>
          <td>
            <input
              type="text"
              data-s-idx="${idx}"
              data-s-field="unit"
              value="${escapeHtml(svc.unit || '')}"
              placeholder="${svc.chargeType === 'stepper' ? 'e.g. helper, hr, floor' : '—'}"
              ${svc.chargeType !== 'stepper' ? 'disabled' : ''}
              aria-label="Unit label"
            />
          </td>
          <td><button type="button" class="icon-btn danger" data-s-delete="${idx}" title="Remove this option">✕</button></td>
        </tr>
      `
      )
      .join('');
  }

  const activeIds = new Set(services.map((s) => s.id));
  const activeNames = new Set(services.map((s) => (s.name || '').trim().toLowerCase()));
  const pool = [...DEFAULT_SERVICES, ...SUGGESTED_SERVICES];
  const available = pool.filter(
    (item) =>
      !activeIds.has(item.id) &&
      !activeNames.has((item.name || '').trim().toLowerCase())
  );

  if (available.length === 0) {
    dom.suggestedServicesList.innerHTML = `<span style="font-size:0.76rem;color:var(--ink-muted);">All suggested options are already in your list — use "+ Add Custom Option" to create more.</span>`;
  } else {
    dom.suggestedServicesList.innerHTML = available
      .map((item) => {
        const tag =
          item.chargeType === 'percent'
            ? `+${item.rate}%`
            : item.chargeType === 'stepper'
            ? `RM ${item.rate}/${item.unit}`
            : `RM ${item.rate}`;
        return `
          <button type="button" class="suggested-chip" data-add-suggested="${escapeHtml(item.id)}">
            <span>+ ${escapeHtml(item.name)}</span>
            <small>${escapeHtml(tag)}</small>
          </button>
        `;
      })
      .join('');
  }
}

// ==================== CLOUD SYNC HELPERS ====================
function setCloudStatus(state, label) {
  dom.cloudStatusPill.className = `cloud-pill ${state}`;
  dom.cloudStatusPill.textContent = label;
}

function getEffectiveUser() {
  if (previewMemberOverride) return previewMemberOverride;
  if (currentMembership) return currentMembership;
  return {
    id: 'guest',
    name: 'Guest',
    email: '',
    role: 'viewer',
    status: 'active',
  };
}

function persistRateCardToStorageAndCloud() {
  saveRateCard(rateCard);
  if (!cloudSession || currentMembership?.role !== 'owner' || currentMembership?.status !== 'active') {
    return;
  }
  setCloudStatus('saving', '☁ Saving…');
  clearTimeout(cloudRateSaveTimer);
  cloudRateSaveTimer = setTimeout(async () => {
    const res = await saveCloudRateCard(rateCard, cloudSession?.user?.id);
    if (res.ok) {
      setCloudStatus('', '☁ Synced');
    } else {
      setCloudStatus('offline', '☁ Save failed');
      showToast('Could not sync rate card to cloud (check Owner sign-in).');
    }
  }, 450);
}

async function syncFromCloudAfterAuth(session) {
  cloudSession = session;
  previewMemberOverride = null;

  if (!session?.user) {
    currentMembership = null;
    cloudTeamMembers = [];
    savedQuotes = loadSavedQuotes();
    renderTeamAccessTab();
    renderSavedQuotes();
    applyUserPermissionsUI();
    return;
  }

  setCloudStatus('saving', '☁ Syncing…');
  currentMembership = await fetchMyCloudMembership(
    session.user.id,
    session.user.email
  );

  if (!currentMembership) {
    currentMembership = {
      id: session.user.id,
      user_id: session.user.id,
      email: session.user.email,
      name: session.user.user_metadata?.full_name || session.user.email.split('@')[0],
      role: 'viewer',
      status: 'active',
    };
  }

  if (currentMembership.status === 'suspended') {
    showToast('Your account is currently suspended by the administrator.');
  }

  // Load shared cloud quotes if staff (owner / dispatcher)
  if (
    currentMembership.status === 'active' &&
    (currentMembership.role === 'owner' || currentMembership.role === 'dispatcher')
  ) {
    const remoteQuotes = await fetchCloudQuotes();
    if (Array.isArray(remoteQuotes)) {
      savedQuotes = remoteQuotes;
    }
  }

  // Load cloud team roster if owner
  if (currentMembership.status === 'active' && currentMembership.role === 'owner') {
    const remoteMembers = await fetchCloudTeamMembers();
    if (Array.isArray(remoteMembers)) {
      cloudTeamMembers = remoteMembers;
    }
  } else {
    cloudTeamMembers = [];
  }

  setCloudStatus('', '☁ Synced');
  renderTeamAccessTab();
  renderSavedQuotes();
  applyUserPermissionsUI();
}

async function loadInitialCloudRateCard() {
  if (!isCloudAvailable()) {
    setCloudStatus('offline', 'Local Mode');
    return;
  }
  setCloudStatus('saving', '☁ Loading…');
  const remoteCard = await fetchCloudRateCard();
  if (remoteCard && remoteCard.vehicles?.length > 0) {
    rateCard = {
      company: { ...rateCard.company, ...(remoteCard.company || {}) },
      vehicles: remoteCard.vehicles,
      rules: { ...rateCard.rules, ...(remoteCard.rules || {}) },
      services:
        Array.isArray(remoteCard.services) && remoteCard.services.length > 0
          ? remoteCard.services
          : rateCard.services,
      containers:
        Array.isArray(remoteCard.containers) && remoteCard.containers.length > 0
          ? remoteCard.containers
          : rateCard.containers,
      containerRules: {
        ...(rateCard.containerRules || {}),
        ...(remoteCard.containerRules || {}),
      },
      coldRoomItems:
        Array.isArray(remoteCard.coldRoomItems) && remoteCard.coldRoomItems.length > 0
          ? remoteCard.coldRoomItems
          : rateCard.coldRoomItems,
      zoneOverrides: Array.isArray(remoteCard.zoneOverrides)
        ? remoteCard.zoneOverrides
        : rateCard.zoneOverrides || [],
    };
    saveRateCard(rateCard);
    renderRateCardTab();
    renderDynamicRuleLabels();
    recalculateAndRender();
    setCloudStatus('', '☁ Synced');
  } else {
    setCloudStatus('', '☁ Connected');
  }
}

// ==================== TEAM & ACCESS RENDERING ====================
function applyUserPermissionsUI() {
  const effective = getEffectiveUser();
  const perms = getUserPermissions(effective);
  const roleDef = ROLES[effective.role] || ROLES.viewer;
  const isSignedIn = Boolean(cloudSession?.user);

  dom.openAuthBtn.classList.toggle('hidden', isSignedIn);
  dom.activeUserPill.classList.toggle('hidden', !isSignedIn);
  dom.signOutBtn.classList.toggle('hidden', !isSignedIn);

  if (isSignedIn) {
    dom.activeUserName.textContent = effective.name || effective.email || 'User';
    dom.activeUserRole.textContent =
      effective.status === 'suspended' ? 'Suspended' : roleDef.label;
    dom.activeUserAvatar.textContent = (effective.name || effective.email || 'U')
      .trim()
      .charAt(0)
      .toUpperCase();
  }

  dom.returnOwnerBtn.classList.toggle('hidden', !previewMemberOverride);
  dom.ratesTabBtn.classList.toggle('hidden', !perms.canEditRates);
  dom.quotesTabBtn.classList.toggle('hidden', !perms.canSaveQuotes);
  dom.accessTabBtn.classList.toggle('hidden', !perms.canManageTeam);

  dom.quickPerKmInput.disabled = !perms.canEditRates;
  dom.openRateCardLink.classList.toggle('hidden', !perms.canEditRates);
  dom.editColdRoomLink?.classList.toggle('hidden', !perms.canEditRates);
  dom.editContainersLink.classList.toggle('hidden', !perms.canEditRates);
  dom.editServicesLink.classList.toggle('hidden', !perms.canEditRates);
  if (!perms.canEditRates) priceListEditMode = false;
  syncPriceListEditButton();
  dom.customPriceBox.classList.toggle('hidden', !perms.canCustomPrice);
  dom.saveQuoteBtn.classList.toggle('hidden', !perms.canSaveQuotes);

  const activePanel = document.querySelector('.tab-panel.active');
  if (
    (activePanel?.id === 'tab-rates' && !perms.canEditRates) ||
    (activePanel?.id === 'tab-quotes' && !perms.canSaveQuotes) ||
    (activePanel?.id === 'tab-access' && !perms.canManageTeam)
  ) {
    switchTab('calculator');
  }
}

function renderTeamAccessTab() {
  dom.teamMembersCount.textContent = String(cloudTeamMembers.length || 1);
  const myUid = cloudSession?.user?.id;

  if (cloudTeamMembers.length === 0) {
    dom.teamMembersTableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center;color:var(--ink-muted);padding:18px;">
          Sign in as Owner to manage team members and cloud invites.
        </td>
      </tr>
    `;
    applyUserPermissionsUI();
    return;
  }

  dom.teamMembersTableBody.innerHTML = cloudTeamMembers
    .map((m) => {
      const isMe = Boolean(myUid && m.user_id === myUid);
      const statusClass =
        m.status === 'active'
          ? 'status-active'
          : m.status === 'suspended'
          ? 'status-suspended'
          : 'status-invited';
      const statusLabel =
        m.status === 'active'
          ? 'Active'
          : m.status === 'suspended'
          ? 'Suspended'
          : 'Pending Invite';

      return `
        <tr>
          <td>
            <div class="access-member-cell">
              <strong>${escapeHtml(m.name)} ${isMe ? '<span class="role-badge role-owner" style="margin-left:4px;">You</span>' : ''}</strong>
              <small>${escapeHtml(m.email)}${m.contact && m.contact !== m.email ? ` · ${escapeHtml(m.contact)}` : ''}</small>
            </div>
          </td>
          <td>
            <select data-member-role="${escapeHtml(m.id)}" ${isMe ? 'disabled' : ''}>
              <option value="owner" ${m.role === 'owner' ? 'selected' : ''}>Owner / Admin</option>
              <option value="dispatcher" ${m.role === 'dispatcher' ? 'selected' : ''}>Dispatcher / Sales</option>
              <option value="viewer" ${m.role === 'viewer' ? 'selected' : ''}>Customer / Viewer</option>
            </select>
          </td>
          <td><span class="status-pill ${statusClass}">${statusLabel}</span></td>
          <td><span class="invite-code-tag">${escapeHtml(m.invite_code || '—')}</span></td>
          <td>
            <div class="access-actions-cell">
              ${!isMe ? `<button type="button" class="btn-ghost-sm" data-member-copy-link="${escapeHtml(m.id)}">Copy Invite</button>` : ''}
              ${!isMe ? `<button type="button" class="btn-ghost-sm" data-member-preview="${escapeHtml(m.id)}">Preview As</button>` : ''}
              ${!isMe ? `<button type="button" class="btn-ghost-sm" data-member-toggle="${escapeHtml(m.id)}">${m.status === 'suspended' ? 'Activate' : 'Suspend'}</button>` : ''}
              ${!isMe ? `<button type="button" class="btn-danger-ghost" data-member-remove="${escapeHtml(m.id)}">Remove</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  applyUserPermissionsUI();
}

function setAuthModalMode(mode) {
  authModalMode = mode;
  dom.authModeBtns.forEach((b) =>
    b.classList.toggle('active', b.dataset.authMode === mode)
  );
  dom.authNameField.classList.toggle('hidden', mode !== 'signup');
  dom.authSubmitBtn.textContent = mode === 'signup' ? 'Create Account' : 'Sign In';
  dom.authErrorMsg.classList.add('hidden');
  dom.authSuccessMsg.classList.add('hidden');
}

function openAuthModal({ mode = 'signin', invite = null } = {}) {
  setAuthModalMode(mode);
  if (invite) {
    const roleDef = ROLES[invite.role] || ROLES.viewer;
    dom.authModalBadge.className = `role-badge ${roleDef.badgeClass}`;
    dom.authModalBadge.textContent = `Invited as ${roleDef.label}`;
    dom.authModalTitle.textContent = `Welcome, ${invite.name}!`;
    dom.authModalDesc.textContent = `Create a password below to activate your ${roleDef.label} access for ${invite.company || rateCard.company.name} (or switch to Sign In if you already registered).`;
    dom.authNameInput.value = invite.name || '';
    dom.authEmailInput.value = invite.email || '';
  } else {
    dom.authModalBadge.className = 'role-badge role-owner';
    dom.authModalBadge.textContent = '☁ Supabase Cloud Account';
    dom.authModalTitle.textContent = 'Sign in to ColdTruck Express';
    dom.authModalDesc.innerHTML =
      'Sign in to edit your live Rate Card, view shared Saved Quotes, and invite team members across devices. The first account created automatically becomes <strong>Owner / Admin</strong>.';
  }
  dom.authPasswordInput.value = '';
  dom.authModal.classList.remove('hidden');
}

function checkIncomingInviteHash() {
  const invite = parseInviteFromHash();
  if (!invite) return;
  openAuthModal({ mode: 'signup', invite });
}

// ==================== FEEDBACK & GITHUB ISSUES ====================
function prefillFeedbackReporter() {
  if (currentMembership) {
    if (!dom.feedbackNameInput.value.trim()) {
      dom.feedbackNameInput.value = currentMembership.name || '';
    }
    if (!dom.feedbackContactInput.value.trim()) {
      dom.feedbackContactInput.value = currentMembership.email || currentMembership.contact || '';
    }
  }
}

function buildFallbackGithubIssueUrl({
  type,
  priority,
  title,
  description,
  reporterName,
  reporterContact,
  screenshotUrls = [],
}) {
  const tagMap = {
    improvement: { label: 'enhancement', tag: 'Improvement' },
    complaint: { label: 'bug', tag: 'Complaint / Bug' },
    pricing: { label: 'pricing', tag: 'Pricing Request' },
  };
  const meta = tagMap[type] || tagMap.improvement;
  const issueTitle = `[${meta.tag}] ${title}`;
  const screenshotsSection =
    screenshotUrls.length > 0
      ? [
          '',
          '### Screenshots / Photos',
          ...screenshotUrls.map((url, idx) => `![Screenshot ${idx + 1}](${url})`),
        ]
      : [];
  const issueBody = [
    `### ${meta.tag}`,
    '',
    description,
    ...screenshotsSection,
    '',
    '---',
    `**Priority:** ${priority}`,
    `**Submitted by:** ${reporterName || 'Anonymous'}`,
    `**Contact / Email:** ${reporterContact || 'Not provided'}`,
    `**Submitted from:** ${window.location.href}`,
  ].join('\n');
  const params = new URLSearchParams({
    title: issueTitle,
    body: issueBody,
    labels: meta.label,
  });
  return `https://github.com/${GITHUB_REPO}/issues/new?${params.toString()}`;
}

function addFeedbackFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) =>
    ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(f.type)
  );
  if (files.length === 0) {
    showToast('Please select PNG, JPG, WebP, or GIF images.');
    return;
  }
  const remaining = Math.max(0, 4 - feedbackAttachments.length);
  if (remaining === 0) {
    showToast('Maximum 4 screenshots per issue.');
    return;
  }
  files.slice(0, remaining).forEach((file) => {
    feedbackAttachments.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    });
  });
  renderFeedbackThumbnails();
}

function clearFeedbackAttachments() {
  feedbackAttachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
  feedbackAttachments = [];
  if (dom.feedbackFilesInput) dom.feedbackFilesInput.value = '';
  renderFeedbackThumbnails();
}

function renderFeedbackThumbnails() {
  if (!dom.feedbackThumbnails) return;
  if (feedbackAttachments.length === 0) {
    dom.feedbackThumbnails.innerHTML = '';
    return;
  }
  dom.feedbackThumbnails.innerHTML = feedbackAttachments
    .map(
      (att, idx) => `
      <div class="thumb-item">
        <img src="${att.previewUrl}" alt="Screenshot ${idx + 1}" />
        <button type="button" class="thumb-remove-btn" data-remove-att="${escapeHtml(att.id)}" title="Remove photo">✕</button>
      </div>
    `
    )
    .join('');
}

async function loadGithubIssues() {
  dom.githubIssuesList.innerHTML = `<div class="empty-state">Loading issues from GitHub…</div>`;
  let issues = [];
  let directApiEnabled = false;

  try {
    const res = await fetch('/api/github-issue');
    if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
      const data = await res.json();
      issues = Array.isArray(data.issues) ? data.issues : [];
      directApiEnabled = Boolean(data.directApiEnabled);
    } else {
      throw new Error('Fallback to public GitHub API');
    }
  } catch {
    try {
      const pubRes = await fetch(
        `https://api.github.com/repos/${GITHUB_REPO}/issues?state=all&per_page=15`,
        { headers: { Accept: 'application/vnd.github+json' } }
      );
      if (pubRes.ok) {
        const raw = await pubRes.json();
        issues = (Array.isArray(raw) ? raw : [])
          .filter((i) => !i.pull_request)
          .map((i) => ({
            number: i.number,
            title: i.title,
            state: i.state,
            url: i.html_url,
            createdAt: i.created_at,
            labels: (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name)),
          }));
      }
    } catch {
      issues = [];
    }
  }

  dom.feedbackApiStatusHint.textContent = directApiEnabled
    ? '✓ Direct 1-click GitHub Issue creation active'
    : 'Opens pre-filled GitHub Issue (or add GITHUB_ISSUES_TOKEN in Vercel for 1-click auto-post)';

  if (issues.length === 0) {
    dom.githubIssuesList.innerHTML = `
      <div class="empty-state">
        <strong>No GitHub issues yet.</strong>
        <p>Submit an improvement or complaint on the left and it will appear here!</p>
      </div>
    `;
    return;
  }

  dom.githubIssuesList.innerHTML = issues
    .map((issue) => {
      const dateStr = new Date(issue.createdAt).toLocaleDateString('en-MY', {
        dateStyle: 'medium',
      });
      const statusCls = issue.state === 'open' ? 'status-active' : 'status-invited';
      const labelsHtml = (issue.labels || [])
        .map((l) => `<span class="issue-label-chip">${escapeHtml(l)}</span>`)
        .join('');
      return `
        <a class="issue-card" href="${escapeHtml(issue.url)}" target="_blank" rel="noopener noreferrer">
          <div class="issue-card-left">
            <span class="issue-title-line">#${issue.number} · ${escapeHtml(issue.title)}</span>
            <div class="issue-meta-line">
              <span>${escapeHtml(dateStr)}</span>
              ${labelsHtml}
            </div>
          </div>
          <span class="status-pill ${statusCls}">${escapeHtml(issue.state)}</span>
        </a>
      `;
    })
    .join('');
}

// ==================== SAVED QUOTES TAB ====================
function renderSavedQuotes() {
  dom.savedQuotesCount.textContent = String(savedQuotes.length);

  if (savedQuotes.length === 0) {
    dom.savedQuotesList.innerHTML = `
      <div class="empty-state">
        <strong>No saved quotes yet.</strong>
        <p>Enter a route, choose a lorry or container, and click <em>Save Quote</em>.</p>
      </div>
    `;
    return;
  }

  dom.savedQuotesList.innerHTML = savedQuotes
    .map((q) => {
      const dateStr = new Date(q.createdAt).toLocaleString('en-MY', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const isColdRoom = q.input?.calcMode === 'coldroom';
      const qDrops = ensureDropPoints(q.input);
      const firstDrop = qDrops[0]?.location || 'Drop-off';
      const lastDrop = qDrops[qDrops.length - 1]?.location || 'Drop-off';
      const routeText = isColdRoom
        ? `❄️ ${q.vehicleName || 'Cold Room Rental'}`
        : qDrops.length > 1
        ? `${q.input.pickup || 'Pick-up'} → ${firstDrop} → … → ${lastDrop}`
        : `${q.input.pickup || 'Pick-up'} → ${lastDrop}`;
      const stopSummary = !isColdRoom && qDrops.length > 1 ? ` · ${qDrops.length} drop points` : '';
      const manpowerCount = sanitizePositive(
        q.input.serviceValues?.manpower ?? q.input.loadersCount ?? 0
      );
      const manpowerSummary = !isColdRoom && manpowerCount > 0 ? ` · ${manpowerCount} helper(s)` : '';
      const clientStr = q.input.customerName ? ` · ${q.input.customerName}` : '';
      const detailText = isColdRoom
        ? `Cold Room Rental${escapeHtml(clientStr)} · ${escapeHtml(dateStr)}`
        : `${escapeHtml(q.vehicleName)} · ${q.totalTripKm} km${stopSummary}${manpowerSummary}${escapeHtml(clientStr)} · ${escapeHtml(dateStr)}`;
      return `
        <div class="saved-quote-item">
          <div class="saved-quote-meta">
            <div class="saved-quote-top">
              <span class="quote-ref-badge">${escapeHtml(q.quoteNumber)}</span>
              <span class="saved-quote-route">${escapeHtml(routeText)}</span>
            </div>
            <div class="saved-quote-details">
              ${detailText}
            </div>
          </div>
          <div class="saved-quote-right">
            <span class="saved-quote-price tabular">${formatRM(q.grandTotal)}</span>
            <div class="saved-quote-btns">
              <button type="button" class="btn-ghost-sm" data-quote-load="${escapeHtml(q.id)}">Load</button>
              <button type="button" class="btn-ghost-sm" data-quote-copy="${escapeHtml(q.id)}">WhatsApp</button>
              <button type="button" class="btn-danger-ghost" data-quote-delete="${escapeHtml(q.id)}">Delete</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

// ==================== PRINT SHEET (QUOTATION OR PRICE LIST) ====================
function renderPrintSheet(quoteNumber = '') {
  const quote = lastComputedQuote || getActiveQuote(calcState);
  const co = rateCard.company;
  const ref = quoteNumber || `${co.quotePrefix || 'HRQ'}-${new Date().getFullYear()}-EST`;
  const drops = ensureDropPoints(calcState);
  const dropsHtml = drops
    .map(
      (d, i) =>
        `<div>Drop Point ${i + 1}: <strong>${escapeHtml(d.location || `Drop ${i + 1}`)}</strong> (${sanitizePositive(d.legKm)} km)</div>`
    )
    .join('');

  dom.printQuotationSheet.innerHTML = `
    <div class="print-sheet">
      <div class="print-head">
        <div>
          <h1 style="margin:0;font-size:22px;color:#f16622;">${escapeHtml(co.name)}</h1>
          <div>SSM Reg: ${escapeHtml(co.regNo)}</div>
          <div>Tel / WhatsApp: ${escapeHtml(co.phone)} · ${escapeHtml(co.email)}</div>
        </div>
        <div style="text-align:right;">
          <h2 style="margin:0;color:#18181b;">${quote.mode === 'container' ? 'CONTAINER QUOTATION' : quote.mode === 'coldroom' ? 'COLD ROOM RENTAL QUOTATION' : 'COLD TRUCK QUOTATION'}</h2>
          <div>Ref: <strong>${escapeHtml(ref)}</strong></div>
          <div>Date: ${new Date().toLocaleDateString('en-MY', { dateStyle: 'long' })}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
        <div>
          ${
            quote.mode === 'coldroom'
              ? `<h3 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#71717a;">Cold Room Facility</h3>
                 <div>Storage: <strong>${quote.storageEnabled ? `${quote.pallets} pallets × ${quote.days} days` : 'Warehouse Handling Only'}</strong></div>
                 <div>Pallet Spec: <strong>1.2m × 1.0m × 1.5m (Max 1,000 kg)</strong></div>`
              : `<h3 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#71717a;">Route (${drops.length} Drop Point${drops.length > 1 ? 's' : ''})</h3>
                 <div>Pick-up: <strong>${escapeHtml(calcState.pickup || (quote.isZonePricingActive ? 'Shah Alam' : 'Pick-up'))}</strong></div>
                 ${dropsHtml}
                 <div>${quote.isZonePricingActive && quote.zoneRate ? `Zone Rate: <strong>${escapeHtml(quote.zoneRate.city)}, ${escapeHtml(quote.zoneRate.state)} (${escapeHtml(quote.zoneRate.postcode)})</strong>` : `Total Distance: <strong>${quote.totalTripKm} km</strong> (${escapeHtml(dom.quoteTripBadge.textContent)})`}</div>`
          }
        </div>
        <div>
          <h3 style="margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#71717a;">Order Details</h3>
          ${calcState.customerName ? `<div>Client: <strong>${escapeHtml(calcState.customerName)}</strong></div>` : ''}
          <div>Item: <strong>${escapeHtml(quote.vehicle.name)}</strong></div>
          ${
            quote.mode === 'container'
              ? `<div>Quantity: <strong>${quote.qty} unit(s)</strong></div>`
              : quote.mode === 'coldroom'
              ? `<div>Line Items: <strong>${quote.activeItemCount} service(s)</strong></div>`
              : `<div>Cargo: <strong>${quote.weightKg.toLocaleString()} kg · ${quote.pallets} pallet(s)</strong></div>`
          }
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr><th>Item</th><th>Details</th><th>Amount (MYR)</th></tr>
        </thead>
        <tbody>
          ${quote.lineItems
            .map(
              (item) => `
            <tr>
              <td><strong>${escapeHtml(item.label)}</strong></td>
              <td>${escapeHtml(item.detail)}</td>
              <td>${item.amount < 0 ? '-' : ''}${formatRM(Math.abs(item.amount))}</td>
            </tr>
          `
            )
            .join('')}
          <tr><td colspan="2"><strong>Subtotal</strong></td><td><strong>${formatRM(quote.amounts.subtotalAfterDiscount)}</strong></td></tr>
          ${
            calcState.includeSst && quote.amounts.sstAmount > 0
              ? `<tr><td colspan="2">Service Tax / SST (${quote.amounts.sstPercent}%)</td><td>${formatRM(quote.amounts.sstAmount)}</td></tr>`
              : ''
          }
          <tr class="print-grand"><td colspan="2">GRAND TOTAL (MYR)</td><td>${formatRM(quote.amounts.grandTotal)}</td></tr>
        </tbody>
      </table>
      ${calcState.notes ? `<p style="margin-top:14px;"><strong>Notes:</strong> ${escapeHtml(calcState.notes)}</p>` : ''}
    </div>
  `;
}

function renderPrintPriceListSheet() {
  const co = rateCard.company;
  const cRules = rateCard.containerRules || {};
  const minMos = cRules.minRentalMonths ?? 6;
  const containers = rateCard.containers || [];
  const vehicles = rateCard.vehicles || [];
  const services = rateCard.services || [];
  const coldRoomItems =
    Array.isArray(rateCard.coldRoomItems) && rateCard.coldRoomItems.length > 0
      ? rateCard.coldRoomItems
      : DEFAULT_COLD_ROOM_ITEMS;
  const sstPct = sanitizePositive(rateCard.rules?.sstPercent ?? 6);

  dom.printQuotationSheet.innerHTML = `
    <div class="print-sheet">
      <div class="print-head">
        <div>
          <h1 style="margin:0;font-size:22px;color:#f16622;">${escapeHtml(co.name)}</h1>
          <div>Tel / WhatsApp: ${escapeHtml(co.phone)} · ${escapeHtml(co.email)}</div>
        </div>
        <div style="text-align:right;">
          <h2 style="margin:0;color:#18181b;">OFFICIAL PRICE LIST (MYR)</h2>
          <div>Effective: ${new Date().toLocaleDateString('en-MY', { dateStyle: 'long' })}</div>
        </div>
      </div>

      <h3 style="margin:14px 0 6px;">Cold Room Rental &amp; Warehouse Handling</h3>
      <table class="print-table">
        <thead><tr><th>Item / Service</th><th>Unit</th><th>Tanpa SST</th><th>Dengan SST ${sstPct}%</th></tr></thead>
        <tbody>
          ${coldRoomItems
            .map(
              (item) => `<tr><td><strong>${escapeHtml(item.name)}</strong></td><td>${escapeHtml(item.unit)}</td><td>${formatRM(item.price)}</td><td>${formatDenganSst(item.price, sstPct)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>

      <h3 style="margin:18px 0 6px;">Container Rental (Minimum ${minMos} Months) &amp; Purchase</h3>
      <table class="print-table">
        <thead><tr><th>Item</th><th>Rental (Min ${minMos} mos)</th><th>Purchase</th><th>Klang Valley Delivery &amp; Pickup</th></tr></thead>
        <tbody>
          ${containers
            .map(
              (c) => `<tr><td><strong>${escapeHtml(c.name)}</strong></td><td>${formatRM(c.rentalPrice)}</td><td>${formatRM(c.purchasePrice)}</td><td>${formatRM(c.kvTransportFee ?? 5000)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>

      <h3 style="margin:18px 0 6px;">Lorry Delivery Rates</h3>
      <table class="print-table">
        <thead><tr><th>Lorry Size</th><th>Capacity</th><th>Base Fare</th><th>Price / km</th></tr></thead>
        <tbody>
          ${vehicles
            .map(
              (v) => `<tr><td><strong>${escapeHtml(v.name)}</strong></td><td>${v.maxWeightKg.toLocaleString()} kg / ${v.maxPallets} pallets</td><td>${formatRM(v.baseRate)} (incl. ${v.includedKm} km)</td><td>${formatRM(v.perKmRate)}/km</td></tr>`
            )
            .join('')}
        </tbody>
      </table>

      <h3 style="margin:18px 0 6px;">Manpower, Multi-Drop &amp; Additional Services</h3>
      <table class="print-table">
        <thead><tr><th>Service</th><th>Description</th><th>Rate</th></tr></thead>
        <tbody>
          <tr><td><strong>Extra Drop Point</strong></td><td>Additional drop-off location</td><td>${formatRM(rateCard.rules.extraStopFee)} / drop</td></tr>
          ${services
            .map((s) => {
              const rateStr =
                s.chargeType === 'percent'
                  ? `+${s.rate}%`
                  : s.chargeType === 'stepper'
                  ? `${formatRM(s.rate)} / ${s.unit || 'unit'}`
                  : formatRM(s.rate);
              return `<tr><td><strong>${escapeHtml(s.name)}</strong></td><td>${escapeHtml(s.description || '')}</td><td>${escapeHtml(rateStr)}</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ==================== SYNC FORM CONTROLS ====================
function syncCalcInputsFromState() {
  dom.modeBtns.forEach((btn) => {
    const isAct = btn.dataset.calcMode === calcState.calcMode;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });
  dom.dealTypeBtns.forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.dealType === calcState.containerDealType)
  );
  dom.billingModeBtns.forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.billingMode === calcState.rentalBillingMode)
  );
  dom.containerTransportBtns.forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.cTransport === calcState.containerTransportMode)
  );

  dom.pickupInput.value = calcState.pickup;
  dom.tripTypeBtns.forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.tripType === calcState.tripType)
  );
  dom.tierBtns.forEach((btn) =>
    btn.classList.toggle('active', btn.dataset.tier === calcState.serviceTier)
  );

  dom.weightKgInput.value = calcState.weightKg;
  dom.palletsInput.value = calcState.pallets;
  dom.tollsInput.value = calcState.tolls;
  dom.fuelSurchargeCheck.checked = calcState.includeFuelSurcharge;
  dom.sstCheck.checked = calcState.includeSst;
  dom.discountValueInput.value = calcState.discountValue;
  dom.discountTypeSelect.value = calcState.discountType;
  dom.customPriceToggle.checked = Boolean(calcState.customPriceEnabled);
  dom.customPriceOverrideInput.value = calcState.customPriceOverride ?? '';
  dom.customerNameInput.value = calcState.customerName;
  dom.notesInput.value = calcState.notes;

  renderDropPoints();
  renderCustomItemsEditor();
  renderDynamicRuleLabels();
  recalculateAndRender();
}

// ==================== EVENT WIRING ====================
function bindEvents() {
  dom.tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  dom.openRateCardLink.addEventListener('click', () => switchTab('rates'));
  dom.priceListEditRatesBtn.addEventListener('click', () => {
    const perms = getUserPermissions(getEffectiveUser());
    if (!perms.canEditRates) {
      if (!cloudSession?.user) {
        openAuthModal({ mode: 'signin' });
        showToast('Sign in as Owner to edit prices directly here');
      } else {
        showToast('Only Owner accounts can edit the master Price List');
      }
      return;
    }
    priceListEditMode = !priceListEditMode;
    renderPriceListTab();
    showToast(
      priceListEditMode
        ? '✏️ Edit Mode ON — changes auto-save to Cloud & Calculator'
        : '✓ Exited Edit Mode'
    );
  });
  dom.editColdRoomLink?.addEventListener('click', () => {
    switchTab('rates');
    dom.coldRoomRateCardSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  dom.editContainersLink.addEventListener('click', () => {
    switchTab('rates');
    dom.containerRateCardSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  dom.editServicesLink.addEventListener('click', () => {
    switchTab('rates');
    dom.servicesRateCardSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Price List Tab Sub-Tabs, Zone Search/Filter, Quick Quote Links & Share Actions
  dom.copyPriceListWaBtn.addEventListener('click', () => {
    copyTextSafe(buildPriceListWhatsAppText(), 'Price list copied for WhatsApp!');
  });
  dom.printPriceListBtn.addEventListener('click', () => {
    renderPrintPriceListSheet();
    window.print();
  });
  dom.priceListContent.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'zoneSearchInput') {
      zoneSearchQuery = t.value;
      zoneRowLimit = 100;
      renderZoneRateTableContent();
      return;
    }

    if (!isPriceListEditable()) return;
    const sstPct = sanitizePositive(rateCard.rules?.sstPercent ?? 6);

    // 1. Inline Cold Truck Zone price edit
    if (t.dataset.plZonePrice) {
      const val = sanitizePositive(t.value);
      const pc = t.dataset.zPc;
      const city = t.dataset.zCity;
      const state = t.dataset.zState;
      const p1 = zoneSelectedTonne === '1ton' ? val : (t.dataset.zP1 === '' ? null : Number(t.dataset.zP1));
      const p3 = zoneSelectedTonne === '3ton' ? val : (t.dataset.zP3 === '' ? null : Number(t.dataset.zP3));
      const p5 = zoneSelectedTonne === '5ton' ? val : (t.dataset.zP5 === '' ? null : Number(t.dataset.zP5));
      if (zoneSelectedTonne === '1ton') t.dataset.zP1 = String(val);
      if (zoneSelectedTonne === '3ton') t.dataset.zP3 = String(val);
      if (zoneSelectedTonne === '5ton') t.dataset.zP5 = String(val);
      upsertZoneRateOverride({ postcode: pc, city, state, price1t: p1, price3t: p3, price5t: p5, notCovered: false });
      const sstCell = t.closest('tr')?.querySelector('[data-pl-zone-sst]');
      if (sstCell) sstCell.innerHTML = `<strong>${escapeHtml(formatDenganSst(val, sstPct))}</strong>`;
      persistRateCardToStorageAndCloud();
      renderZoneOverrides();
      recalculateAndRender();
      return;
    }

    // 2. Inline Cold Room item edit
    if (t.dataset.plCrIdx !== undefined && t.dataset.plCrField) {
      const idx = Number(t.dataset.plCrIdx);
      const field = t.dataset.plCrField;
      if (!rateCard.coldRoomItems?.[idx]) return;
      rateCard.coldRoomItems[idx][field] = field === 'price' ? sanitizePositive(t.value) : t.value;
      if (field === 'price') {
        const sstCell = dom.priceListContent.querySelector(`[data-pl-cr-sst="${idx}"]`);
        if (sstCell) sstCell.innerHTML = `<strong>${escapeHtml(formatDenganSst(rateCard.coldRoomItems[idx].price, sstPct))}</strong>`;
      }
      persistRateCardToStorageAndCloud();
      renderRateCardColdRoom();
      recalculateAndRender();
      return;
    }

    // 3. Inline Container edit
    if (t.dataset.plCIdx !== undefined && t.dataset.plCField) {
      const idx = Number(t.dataset.plCIdx);
      const field = t.dataset.plCField;
      if (!rateCard.containers?.[idx]) return;
      if (field === 'name' || field === 'dimensions') {
        rateCard.containers[idx][field] = t.value;
        if (field === 'name') rateCard.containers[idx].shortName = t.value.slice(0, 12);
      } else {
        rateCard.containers[idx][field] = sanitizePositive(t.value);
      }
      persistRateCardToStorageAndCloud();
      renderRateCardContainers();
      recalculateAndRender();
      return;
    }

    if (t.dataset.plCrule) {
      if (!rateCard.containerRules) rateCard.containerRules = {};
      rateCard.containerRules[t.dataset.plCrule] = sanitizePositive(t.value);
      persistRateCardToStorageAndCloud();
      renderRateCardContainers();
      recalculateAndRender();
      return;
    }

    // 4. Inline Distance Lorry edit
    if (t.dataset.plVIdx !== undefined && t.dataset.plVField) {
      const idx = Number(t.dataset.plVIdx);
      const field = t.dataset.plVField;
      if (!rateCard.vehicles?.[idx]) return;
      rateCard.vehicles[idx][field] = field === 'name' ? t.value : sanitizePositive(t.value);
      if (field === 'name') rateCard.vehicles[idx].shortName = t.value.slice(0, 14);
      persistRateCardToStorageAndCloud();
      renderRateCardTab();
      recalculateAndRender();
      return;
    }

    // 5. Inline Service rate edit
    if (t.dataset.plSvcIdx !== undefined) {
      const idx = Number(t.dataset.plSvcIdx);
      if (!rateCard.services?.[idx]) return;
      rateCard.services[idx].rate = sanitizePositive(t.value);
      persistRateCardToStorageAndCloud();
      renderRateCardServices();
      recalculateAndRender();
      return;
    }

    // 6. Inline Global Rule edit
    if (t.dataset.plRule) {
      rateCard.rules[t.dataset.plRule] = sanitizePositive(t.value);
      persistRateCardToStorageAndCloud();
      renderRateCardTab();
      renderDynamicRuleLabels();
      recalculateAndRender();
    }
  });
  dom.priceListContent.addEventListener('change', (e) => {
    if (e.target.id === 'zoneStateFilterSelect') {
      zoneStateFilter = e.target.value;
      zoneRowLimit = 100;
      renderZoneRateTableContent();
    }
  });
  dom.priceListContent.addEventListener('click', (e) => {
    if (e.target.closest('[data-pl-exit-edit]')) {
      priceListEditMode = false;
      renderPriceListTab();
      showToast('✓ Exited Edit Mode');
      return;
    }

    if (e.target.closest('[data-pl-goto-services]')) {
      switchTab('rates');
      dom.servicesRateCardSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    // Add new Poskod inline
    if (e.target.id === 'plAddZoneBtn' && isPriceListEditable()) {
      const pc = (document.getElementById('plNewZonePc')?.value || '').replace(/\D/g, '').padStart(5, '0');
      const city = (document.getElementById('plNewZoneCity')?.value || '').trim().toUpperCase();
      const state = (document.getElementById('plNewZoneState')?.value || '').trim().toUpperCase();
      const p1Raw = document.getElementById('plNewZoneP1')?.value ?? '';
      const p3Raw = document.getElementById('plNewZoneP3')?.value ?? '';
      const p5Raw = document.getElementById('plNewZoneP5')?.value ?? '';
      if (!/^\d{5}$/.test(pc) || !city || !state) {
        showToast('Enter 5-digit Poskod, Bandar, and Negeri.');
        return;
      }
      upsertZoneRateOverride({
        postcode: pc,
        city,
        state,
        price1t: p1Raw === '' ? null : sanitizePositive(p1Raw),
        price3t: p3Raw === '' ? null : sanitizePositive(p3Raw),
        price5t: p5Raw === '' ? null : sanitizePositive(p5Raw),
        notCovered: p1Raw === '' && p3Raw === '' && p5Raw === '',
      });
      persistRateCardToStorageAndCloud();
      renderZoneOverrides();
      renderPriceListTab();
      recalculateAndRender();
      showToast(`Saved Poskod ${pc} (${city})`);
      return;
    }

    // Toggle Not Covered / Enable on a zone row
    const toggleCoverBtn = e.target.closest('[data-pl-zone-toggle-cover]');
    if (toggleCoverBtn && isPriceListEditable()) {
      const pc = toggleCoverBtn.dataset.zPc;
      const city = toggleCoverBtn.dataset.zCity;
      const state = toggleCoverBtn.dataset.zState;
      const currentlyNc = toggleCoverBtn.dataset.zNc === '1';
      if (currentlyNc) {
        const p1 = toggleCoverBtn.dataset.zP1 ? Number(toggleCoverBtn.dataset.zP1) : 1000;
        const p3 = toggleCoverBtn.dataset.zP3 ? Number(toggleCoverBtn.dataset.zP3) : 1200;
        const p5 = toggleCoverBtn.dataset.zP5 ? Number(toggleCoverBtn.dataset.zP5) : 1400;
        upsertZoneRateOverride({ postcode: pc, city, state, price1t: p1, price3t: p3, price5t: p5, notCovered: false });
      } else {
        upsertZoneRateOverride({ postcode: pc, city, state, price1t: null, price3t: null, price5t: null, notCovered: true });
      }
      persistRateCardToStorageAndCloud();
      renderZoneOverrides();
      renderZoneRateTableContent();
      recalculateAndRender();
      return;
    }

    // Reset overridden zone row back to original Excel price
    const resetZoneBtn = e.target.closest('[data-pl-zone-reset]');
    if (resetZoneBtn && isPriceListEditable()) {
      removeZoneRateOverride(resetZoneBtn.dataset.zPc, resetZoneBtn.dataset.zCity);
      persistRateCardToStorageAndCloud();
      renderZoneOverrides();
      renderZoneRateTableContent();
      recalculateAndRender();
      showToast(`Restored default price for ${resetZoneBtn.dataset.zCity}`);
      return;
    }

    // Add / Delete Cold Room item inline
    if (e.target.closest('[data-pl-add-cr]') && isPriceListEditable()) {
      if (!Array.isArray(rateCard.coldRoomItems)) rateCard.coldRoomItems = [];
      rateCard.coldRoomItems.push({
        id: `cr-${Date.now()}`,
        code: String(rateCard.coldRoomItems.length + 1),
        name: 'New Cold Room Service',
        unit: 'Pallet',
        price: 25,
        note: '',
      });
      persistRateCardToStorageAndCloud();
      renderRateCardColdRoom();
      renderPriceListTab();
      recalculateAndRender();
      showToast('Added Cold Room item');
      return;
    }
    const delCrBtn = e.target.closest('[data-pl-cr-del]');
    if (delCrBtn && isPriceListEditable()) {
      const idx = Number(delCrBtn.dataset.plCrDel);
      if (rateCard.coldRoomItems?.[idx] && !rateCard.coldRoomItems[idx].isStorage) {
        rateCard.coldRoomItems.splice(idx, 1);
        persistRateCardToStorageAndCloud();
        renderRateCardColdRoom();
        renderPriceListTab();
        recalculateAndRender();
        showToast('Removed Cold Room item');
      }
      return;
    }

    // Add / Delete Container inline
    if (e.target.closest('[data-pl-add-container]') && isPriceListEditable()) {
      if (!Array.isArray(rateCard.containers)) rateCard.containers = [];
      rateCard.containers.push({
        id: `cont-${Date.now()}`,
        name: '20ft Reefer Container',
        shortName: '20ft Reefer',
        dimensions: '6.06 × 2.44 × 2.59 m',
        rentalPrice: 3500,
        purchasePrice: 38000,
        kvTransportFee: 5000,
      });
      persistRateCardToStorageAndCloud();
      renderRateCardContainers();
      renderPriceListTab();
      recalculateAndRender();
      showToast('Added new container item');
      return;
    }
    const delContBtn = e.target.closest('[data-pl-c-del]');
    if (delContBtn && isPriceListEditable() && rateCard.containers?.length > 1) {
      rateCard.containers.splice(Number(delContBtn.dataset.plCDel), 1);
      persistRateCardToStorageAndCloud();
      renderRateCardContainers();
      renderPriceListTab();
      recalculateAndRender();
      showToast('Removed container item');
      return;
    }

    // Add / Delete Lorry inline
    if (e.target.closest('[data-pl-add-vehicle]') && isPriceListEditable()) {
      rateCard.vehicles.push({
        id: `lorry-${Date.now()}`,
        name: '8-Ton Lorry (20 ft)',
        shortName: '8-Ton (20ft)',
        subtitle: 'Custom heavy lorry',
        maxWeightKg: 8000,
        maxPallets: 12,
        maxCbm: 34,
        baseRate: 420,
        includedKm: 20,
        perKmRate: 4.4,
        overweightPer100Kg: 22,
        extraPalletFee: 70,
        iconType: 'lorry-5t',
      });
      persistRateCardToStorageAndCloud();
      renderRateCardTab();
      renderPriceListTab();
      recalculateAndRender();
      showToast('Added new lorry size');
      return;
    }
    const delVehBtn = e.target.closest('[data-pl-v-del]');
    if (delVehBtn && isPriceListEditable() && rateCard.vehicles?.length > 1) {
      rateCard.vehicles.splice(Number(delVehBtn.dataset.plVDel), 1);
      persistRateCardToStorageAndCloud();
      renderRateCardTab();
      renderPriceListTab();
      recalculateAndRender();
      showToast('Removed lorry size');
      return;
    }

    const subTabBtn = e.target.closest('[data-pl-subtab]');
    if (subTabBtn) {
      priceListSubTab = subTabBtn.dataset.plSubtab;
      renderPriceListTab();
      return;
    }

    const tonneBtn = e.target.closest('[data-zone-tonne-tab]');
    if (tonneBtn) {
      zoneSelectedTonne = tonneBtn.dataset.zoneTonneTab;
      dom.priceListContent.querySelectorAll('[data-zone-tonne-tab]').forEach((b) => {
        b.classList.toggle('active', b === tonneBtn);
      });
      renderZoneRateTableContent();
      return;
    }

    if (e.target.id === 'zoneLoadMoreBtn') {
      zoneRowLimit += 100;
      renderZoneRateTableContent();
      return;
    }

    if (e.target.id === 'zoneShowAllBtn') {
      zoneRowLimit = 5000;
      renderZoneRateTableContent();
      return;
    }

    const btn = e.target.closest('[data-quick-quote]');
    if (!btn) return;
    const type = btn.dataset.quickQuote;
    const itemId = btn.dataset.itemId;
    if (type === 'zone') {
      const zCity = btn.dataset.zoneCity || '';
      const zState = btn.dataset.zoneState || '';
      const zPostcode = btn.dataset.zonePostcode || '';
      const zTonne = btn.dataset.zoneTonne || '1ton';
      calcState.calcMode = 'lorry';
      calcState.pricingBasis = 'zone';
      calcState.vehicleId = zTonne;
      calcState.pickup = 'Shah Alam';
      calcState.pickupCoords = null;
      calcState.dropPoints = [
        {
          id: `drop-zone-${Date.now()}`,
          location: `${zCity}, ${zState} (${zPostcode})`,
          coords: null,
          type: 'dropoff',
          legKm: 0,
        },
      ];
      lastRouteGeometry = null;
      syncCalcInputsFromState();
      switchTab('calculator');
      resolveRouteDistances({ allowOnline: true, updateTolls: false });
      showToast(`Loaded Shah Alam → ${zCity} (${zPostcode}) zone rate`);
      return;
    } else if (type === 'coldroom') {
      calcState.calcMode = 'coldroom';
    } else if (type === 'lorry') {
      calcState.calcMode = 'lorry';
      calcState.vehicleId = itemId;
    } else if (type === 'container-rental') {
      calcState.calcMode = 'container';
      calcState.containerDealType = 'rental';
      calcState.containerId = itemId;
    } else if (type === 'container-purchase') {
      calcState.calcMode = 'container';
      calcState.containerDealType = 'purchase';
      calcState.containerId = itemId;
    }
    syncCalcInputsFromState();
    switchTab('calculator');
    showToast('Loaded item into calculator');
  });

  // Zone vs Distance Toggle inside Calculator
  dom.zoneModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.pricingBasis = btn.dataset.zoneMode === 'distance' ? 'distance' : 'zone';
      recalculateAndRender();
    });
  });

  // Cold Room Controls inside Calculator
  dom.coldRoomStorageToggle?.addEventListener('change', (e) => {
    calcState.coldRoomStorageEnabled = e.target.checked;
    recalculateAndRender();
  });
  dom.crPalletsMinus?.addEventListener('click', () => {
    const storageItem = (rateCard.coldRoomItems || []).find((i) => i.isStorage);
    const minQty = Math.max(1, Math.floor(sanitizePositive(storageItem?.minQty ?? 5)));
    calcState.coldRoomPallets = Math.max(minQty, calcState.coldRoomPallets - 1);
    recalculateAndRender();
  });
  dom.crPalletsPlus?.addEventListener('click', () => {
    calcState.coldRoomPallets += 1;
    recalculateAndRender();
  });
  dom.crDaysMinus?.addEventListener('click', () => {
    const storageItem = (rateCard.coldRoomItems || []).find((i) => i.isStorage);
    const minDays = Math.max(1, Math.floor(sanitizePositive(storageItem?.minDays ?? 14)));
    calcState.coldRoomDays = Math.max(minDays, calcState.coldRoomDays - 1);
    recalculateAndRender();
  });
  dom.crDaysPlus?.addEventListener('click', () => {
    calcState.coldRoomDays += 1;
    recalculateAndRender();
  });
  dom.clearColdRoomQtyBtn?.addEventListener('click', () => {
    calcState.coldRoomQuantities = {};
    recalculateAndRender();
    showToast('Cleared warehouse handling quantities');
  });
  dom.coldRoomItemsList?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cr-step]');
    if (!btn) return;
    const itemId = btn.dataset.crStep;
    const delta = Number(btn.dataset.delta);
    const current = sanitizePositive(calcState.coldRoomQuantities?.[itemId] ?? 0);
    const next = Math.max(0, current + delta);
    calcState.coldRoomQuantities = {
      ...(calcState.coldRoomQuantities || {}),
      [itemId]: next,
    };
    recalculateAndRender();
  });

  // Mode Switcher (Cold Truck vs Cold Room vs Container)
  dom.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.calcMode = btn.dataset.calcMode;
      dom.modeBtns.forEach((b) => {
        const isAct = b === btn;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-selected', String(isAct));
      });
      recalculateAndRender();
      if (calcState.calcMode !== 'coldroom') {
        setTimeout(() => routeMap?.invalidateSize(), 60);
      }
    });
  });

  // Container Controls
  dom.dealTypeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.containerDealType = btn.dataset.dealType;
      dom.dealTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      recalculateAndRender();
    });
  });
  dom.containerGrid.addEventListener('click', (e) => {
    const card = e.target.closest('[data-container-id]');
    if (!card) return;
    calcState.containerId = card.dataset.containerId;
    recalculateAndRender();
  });
  dom.containerQtyMinus.addEventListener('click', () => {
    calcState.containerQty = Math.max(1, calcState.containerQty - 1);
    recalculateAndRender();
  });
  dom.containerQtyPlus.addEventListener('click', () => {
    calcState.containerQty += 1;
    recalculateAndRender();
  });
  dom.rentalMonthsMinus.addEventListener('click', () => {
    const minMos = Math.max(1, Math.floor(sanitizePositive(rateCard.containerRules?.minRentalMonths ?? 6)));
    calcState.rentalMonths = Math.max(minMos, calcState.rentalMonths - 1);
    recalculateAndRender();
  });
  dom.rentalMonthsPlus.addEventListener('click', () => {
    calcState.rentalMonths += 1;
    recalculateAndRender();
  });
  dom.billingModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.rentalBillingMode = btn.dataset.billingMode;
      dom.billingModeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      recalculateAndRender();
    });
  });
  dom.containerTransportBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.containerTransportMode = btn.dataset.cTransport;
      dom.containerTransportBtns.forEach((b) => b.classList.toggle('active', b === btn));
      recalculateAndRender();
    });
  });

  // Map Controls
  dom.mapRecenterBtn.addEventListener('click', () => routeMap?.recenter());
  dom.mapStyleBtn.addEventListener('click', () => {
    if (!routeMap) return;
    const style = routeMap.toggleStyle();
    dom.mapStyleBtn.textContent = style === 'satellite' ? '🛰 Satellite' : '🗺 Street';
  });
  dom.mapExpandBtn.addEventListener('click', () => {
    const expanded = dom.mapStage.classList.toggle('map-expanded');
    dom.mapExpandBtn.textContent = expanded ? '⤡ Show Breakdown' : '⤢ Expand Map';
    routeMap?.invalidateSize();
    setTimeout(() => routeMap?.recenter(), 120);
  });

  // Autocomplete Dropdown
  dom.placesDropdown.addEventListener('mousedown', (e) => {
    const opt = e.target.closest('[data-place-idx]');
    if (!opt) return;
    e.preventDefault();
    const chosen = activeAutocomplete.items[Number(opt.dataset.placeIdx)];
    if (chosen) selectPlaceSuggestion(chosen);
  });
  document.addEventListener('click', (e) => {
    if (!dom.placesDropdown.contains(e.target) && e.target !== activeAutocomplete.inputEl) {
      hidePlacesDropdown();
    }
  });

  // Quick Route Presets (if container present)
  if (dom.routePresetsList) {
    dom.routePresetsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset-index]');
      if (!btn) return;
      const preset = ROUTE_PRESETS[Number(btn.dataset.presetIndex)];
      if (!preset) return;
      lastRouteGeometry = null;
      lastRealDurationMin = null;
      calcState.pickup = preset.pickup;
      calcState.pickupCoords = null;
      calcState.dropPoints = Array.isArray(preset.stops)
        ? [
            ...preset.stops.map((s, idx) => ({
              id: `drop-${Date.now()}-${idx}`,
              location: s.location,
              coords: null,
              type: s.type || 'dropoff',
              legKm: s.legKm,
            })),
            {
              id: `drop-${Date.now()}-last`,
              location: preset.destination,
              coords: null,
              type: 'dropoff',
              legKm: preset.distanceKm,
            },
          ]
        : [
            {
              id: `drop-${Date.now()}-0`,
              location: preset.destination,
              coords: null,
              type: 'dropoff',
              legKm: preset.distanceKm,
            },
          ];
      calcState.tolls = preset.tolls ?? 0;
      syncCalcInputsFromState();
      resolveRouteDistances({ allowOnline: true, updateTolls: false });
      showToast(`Applied route: ${preset.label}`);
    });
  }

  // Reverse Route Order
  dom.swapRouteBtn.addEventListener('click', () => {
    const drops = ensureDropPoints(calcState);
    const full = [
      { location: calcState.pickup, coords: calcState.pickupCoords },
      ...drops.map((d) => ({ location: d.location, coords: d.coords })),
    ].reverse();
    calcState.pickup = full[0].location;
    calcState.pickupCoords = full[0].coords;
    calcState.dropPoints = full.slice(1).map((item, idx) => ({
      id: drops[idx]?.id || `drop-${Date.now()}-${idx}`,
      location: item.location,
      coords: item.coords,
      type: 'dropoff',
      legKm: drops[idx]?.legKm ?? 15,
    }));
    dom.pickupInput.value = calcState.pickup;
    renderDropPoints();
    lastRouteGeometry = null;
    resolveRouteDistances({ allowOnline: true, updateTolls: true });
    showToast('Reversed route order');
  });

  // Trip Type
  dom.tripTypeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.tripType = btn.dataset.tripType;
      dom.tripTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      recalculateAndRender();
    });
  });

  // Pick-up Input
  dom.pickupInput.addEventListener('focus', () => openAutocompleteFor(dom.pickupInput, 'pickup'));
  dom.pickupInput.addEventListener('input', (e) => {
    calcState.pickup = e.target.value;
    calcState.pickupCoords = null;
    lastRouteGeometry = null;
    openAutocompleteFor(dom.pickupInput, 'pickup');
    resolveRouteDistances({ allowOnline: false, updateTolls: true });
  });
  dom.pickupInput.addEventListener('keydown', handleAutocompleteKeydown);
  dom.pickupInput.addEventListener('blur', () => {
    setTimeout(() => {
      if (activeAutocomplete.inputEl === dom.pickupInput) hidePlacesDropdown();
      if (calcState.pickup.trim() && !calcState.pickupCoords) {
        resolveRouteDistances({ allowOnline: true, updateTolls: true });
      }
    }, 150);
  });

  // Grab-Style "+ Add Drop Point" Button
  dom.addDropPointBtn.addEventListener('click', () => {
    const drops = ensureDropPoints(calcState);
    drops.push({
      id: `drop-${Date.now()}`,
      location: '',
      coords: null,
      type: 'dropoff',
      legKm: 15,
    });
    lastRouteGeometry = null;
    renderDropPoints();
    recalculateAndRender();
    const newInput = dom.dropPointsList.querySelector(
      `input[data-drop-idx="${drops.length - 1}"][data-drop-field="location"]`
    );
    if (newInput) newInput.focus();
    showToast(`Added Drop Point ${drops.length}`);
  });

  dom.recalcDistanceBtn.addEventListener('click', () => {
    calcState.pickupCoords = null;
    ensureDropPoints(calcState).forEach((d) => (d.coords = null));
    resolveRouteDistances({ allowOnline: true, updateTolls: true });
  });

  // Dynamic Drop Points Delegation
  dom.dropPointsList.addEventListener('focusin', (e) => {
    if (e.target.dataset.dropField === 'location') {
      openAutocompleteFor(e.target, 'drop', Number(e.target.dataset.dropIdx));
    }
  });
  dom.dropPointsList.addEventListener('focusout', (e) => {
    if (e.target.dataset.dropField === 'location') {
      const idx = Number(e.target.dataset.dropIdx);
      const inputEl = e.target;
      setTimeout(() => {
        if (activeAutocomplete.inputEl === inputEl) hidePlacesDropdown();
        const drop = calcState.dropPoints[idx];
        if (drop && drop.location.trim() && !drop.coords) {
          resolveRouteDistances({ allowOnline: true, updateTolls: true });
        }
      }, 150);
    }
  });
  dom.dropPointsList.addEventListener('keydown', (e) => {
    if (e.target.dataset.dropField === 'location') handleAutocompleteKeydown(e);
  });
  dom.dropPointsList.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.dropIdx);
    const field = e.target.dataset.dropField;
    const drop = calcState.dropPoints[idx];
    if (!Number.isInteger(idx) || !field || !drop) return;

    if (field === 'legKm') {
      drop.legKm = sanitizePositive(e.target.value);
      lastRealDurationMin = null;
      setDistanceStatus('manual', 'Using manual leg distance (km).');
      recalculateAndRender();
    } else if (field === 'location') {
      drop.location = e.target.value;
      drop.coords = null;
      lastRouteGeometry = null;
      openAutocompleteFor(e.target, 'drop', idx);
      resolveRouteDistances({ allowOnline: false, updateTolls: true });
      recalculateAndRender();
    }
  });
  dom.dropPointsList.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('[data-drop-remove]');
    if (removeBtn && calcState.dropPoints.length > 1) {
      calcState.dropPoints.splice(Number(removeBtn.dataset.dropRemove), 1);
      lastRouteGeometry = null;
      renderDropPoints();
      resolveRouteDistances({ allowOnline: true, updateTolls: true });
      return;
    }

    const moveBtn = e.target.closest('[data-drop-move]');
    if (moveBtn) {
      const idx = Number(moveBtn.dataset.dropMove);
      const dir = Number(moveBtn.dataset.dir);
      const target = idx + dir;
      if (target >= 0 && target < calcState.dropPoints.length) {
        const [item] = calcState.dropPoints.splice(idx, 1);
        calcState.dropPoints.splice(target, 0, item);
        lastRouteGeometry = null;
        renderDropPoints();
        resolveRouteDistances({ allowOnline: true, updateTolls: true });
      }
    }
  });

  // Inline RM/km Editor
  dom.quickPerKmInput.addEventListener('input', (e) => {
    const vehicle = rateCard.vehicles.find((v) => v.id === calcState.vehicleId);
    if (!vehicle) return;
    vehicle.perKmRate = sanitizePositive(e.target.value);
    persistRateCardToStorageAndCloud();
    renderRateCardTab();
    recalculateAndRender();
  });

  // Lorry Selection & Upgrade
  dom.vehicleGrid.addEventListener('click', (e) => {
    const card = e.target.closest('[data-vehicle-id]');
    if (!card) return;
    calcState.vehicleId = card.dataset.vehicleId;
    recalculateAndRender();
  });
  dom.upgradeVehicleBtn.addEventListener('click', () => {
    const upgradeId = dom.upgradeVehicleBtn.dataset.upgradeId;
    if (!upgradeId) return;
    calcState.vehicleId = upgradeId;
    recalculateAndRender();
    showToast(`Switched to ${lastComputedQuote.vehicle.name}`);
  });

  // Cargo & Speed Tier
  dom.weightKgInput.addEventListener('input', (e) => {
    calcState.weightKg = sanitizePositive(e.target.value);
    recalculateAndRender();
  });
  dom.palletsInput.addEventListener('input', (e) => {
    calcState.pallets = Math.floor(sanitizePositive(e.target.value));
    recalculateAndRender();
  });
  dom.tierBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.serviceTier = btn.dataset.tier;
      dom.tierBtns.forEach((b) => b.classList.toggle('active', b === btn));
      recalculateAndRender();
    });
  });

  // Dynamic Services (Steppers & Toggles)
  dom.dynamicServicesList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-svc-step]');
    if (!btn) return;
    const svcId = btn.dataset.svcStep;
    const delta = Number(btn.dataset.delta);
    const current = sanitizePositive(calcState.serviceValues?.[svcId] ?? 0);
    const next = Math.max(0, Math.round((current + delta) * 10) / 10);
    calcState.serviceValues = { ...(calcState.serviceValues || {}), [svcId]: next };
    recalculateAndRender();
  });
  dom.dynamicServicesList.addEventListener('change', (e) => {
    const toggleId = e.target.dataset.svcToggle;
    if (!toggleId) return;
    calcState.serviceValues = {
      ...(calcState.serviceValues || {}),
      [toggleId]: e.target.checked,
    };
    recalculateAndRender();
  });

  // Tolls, Discount, Fuel, SST, Metadata
  dom.tollsInput.addEventListener('input', (e) => {
    calcState.tolls = sanitizePositive(e.target.value);
    recalculateAndRender();
  });
  document.querySelectorAll('[data-add-toll]').forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.tolls = sanitizePositive(calcState.tolls) + Number(btn.dataset.addToll);
      dom.tollsInput.value = calcState.tolls;
      recalculateAndRender();
    });
  });
  document.querySelectorAll('[data-clear-toll]').forEach((btn) => {
    btn.addEventListener('click', () => {
      calcState.tolls = 0;
      dom.tollsInput.value = 0;
      recalculateAndRender();
    });
  });
  dom.discountValueInput.addEventListener('input', (e) => {
    calcState.discountValue = sanitizePositive(e.target.value);
    recalculateAndRender();
  });
  dom.discountTypeSelect.addEventListener('change', (e) => {
    calcState.discountType = e.target.value;
    recalculateAndRender();
  });
  dom.fuelSurchargeCheck.addEventListener('change', (e) => {
    calcState.includeFuelSurcharge = e.target.checked;
    recalculateAndRender();
  });
  dom.sstCheck.addEventListener('change', (e) => {
    calcState.includeSst = e.target.checked;
    recalculateAndRender();
  });
  dom.customerNameInput.addEventListener('input', (e) => {
    calcState.customerName = e.target.value;
  });
  dom.notesInput.addEventListener('input', (e) => {
    calcState.notes = e.target.value;
  });

  // Custom Price Adjustments
  dom.addCustomItemBtn.addEventListener('click', () => {
    calcState.customItems.push({ id: `ci-${Date.now()}`, label: '', amount: 50 });
    renderCustomItemsEditor();
    recalculateAndRender();
  });
  dom.customItemsEditor.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.customIdx);
    const field = e.target.dataset.customField;
    if (!Number.isInteger(idx) || !field || !calcState.customItems[idx]) return;
    if (field === 'label') {
      calcState.customItems[idx].label = e.target.value;
    } else if (field === 'amount') {
      const parsed = Number(e.target.value);
      calcState.customItems[idx].amount = Number.isFinite(parsed) ? parsed : 0;
    }
    recalculateAndRender();
  });
  dom.customItemsEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-custom-remove]');
    if (!btn) return;
    calcState.customItems.splice(Number(btn.dataset.customRemove), 1);
    renderCustomItemsEditor();
    recalculateAndRender();
  });
  dom.customPriceToggle.addEventListener('change', (e) => {
    calcState.customPriceEnabled = e.target.checked;
    if (calcState.customPriceEnabled && calcState.customPriceOverride === '') {
      const currentCalc = lastComputedQuote?.amounts?.calculatedGrandTotal || 0;
      calcState.customPriceOverride = Math.round(currentCalc);
      dom.customPriceOverrideInput.value = calcState.customPriceOverride;
    }
    recalculateAndRender();
  });
  dom.customPriceOverrideInput.addEventListener('input', (e) => {
    const raw = e.target.value;
    calcState.customPriceOverride = raw === '' ? '' : sanitizePositive(raw);
    recalculateAndRender();
  });

  // Footer Actions
  dom.saveQuoteBtn.addEventListener('click', async () => {
    const quote = lastComputedQuote || getActiveQuote(calcState);
    const quoteNumber = nextQuoteNumber(rateCard.company.quotePrefix);
    const payload = {
      quoteNumber,
      vehicleName: quote.vehicle.name,
      totalTripKm: quote.totalTripKm,
      grandTotal: quote.amounts.grandTotal,
      input: JSON.parse(JSON.stringify(calcState)),
      createdByName: currentMembership?.name || '',
    };

    if (cloudSession && (currentMembership?.role === 'owner' || currentMembership?.role === 'dispatcher')) {
      try {
        const saved = await insertCloudQuote(payload);
        savedQuotes.unshift(saved);
        renderSavedQuotes();
        showToast(`☁ Saved ${quoteNumber} to cloud`);
        return;
      } catch (err) {
        showToast(`Cloud save error: ${err?.message || 'saved locally instead'}`);
      }
    }

    savedQuotes.unshift({
      id: `q-${Date.now()}`,
      createdAt: new Date().toISOString(),
      ...payload,
    });
    saveQuotesList(savedQuotes);
    renderSavedQuotes();
    showToast(`Saved quotation ${quoteNumber}`);
  });
  dom.copyWhatsappBtn.addEventListener('click', () => {
    const quote = lastComputedQuote || getActiveQuote(calcState);
    const text = buildWhatsAppSummary(buildCalculatorInput(calcState), quote, rateCard.company);
    copyTextSafe(text, 'WhatsApp quote copied!');
  });
  dom.printQuoteBtn.addEventListener('click', () => {
    renderPrintSheet();
    window.print();
  });
  dom.resetCalcBtn.addEventListener('click', () => {
    calcState = createInitialCalcState();
    lastRouteGeometry = null;
    lastRealDurationMin = null;
    syncCalcInputsFromState();
    resolveRouteDistances({ allowOnline: true, updateTolls: false });
    showToast('Calculator reset');
  });

  // ==================== RATE CARD EVENTS ====================
  dom.rateCardVehiclesBody.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.vIdx);
    const field = e.target.dataset.vField;
    if (!Number.isInteger(idx) || !field || !rateCard.vehicles[idx]) return;
    const val = field === 'name' ? e.target.value : sanitizePositive(e.target.value);
    rateCard.vehicles[idx][field] = val;
    if (field === 'name') rateCard.vehicles[idx].shortName = val.slice(0, 14);
    persistRateCardToStorageAndCloud();
    recalculateAndRender();
  });
  dom.rateCardVehiclesBody.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-v-delete]');
    if (!delBtn || rateCard.vehicles.length <= 1) return;
    const removed = rateCard.vehicles.splice(Number(delBtn.dataset.vDelete), 1)[0];
    persistRateCardToStorageAndCloud();
    renderRateCardTab();
    recalculateAndRender();
    showToast(`Removed ${removed.name}`);
  });
  dom.addVehicleBtn.addEventListener('click', () => {
    rateCard.vehicles.push({
      id: `lorry-${Date.now()}`,
      name: '8-Ton Lorry (20 ft)',
      shortName: '8-Ton (20ft)',
      subtitle: 'Custom heavy lorry',
      maxWeightKg: 8000,
      maxPallets: 12,
      maxCbm: 34,
      baseRate: 420,
      includedKm: 20,
      perKmRate: 4.4,
      overweightPer100Kg: 22,
      extraPalletFee: 70,
      iconType: 'lorry-5t',
    });
    persistRateCardToStorageAndCloud();
    renderRateCardTab();
    recalculateAndRender();
    showToast('Added new lorry size');
  });

  // Editable Cold Room Price List
  dom.addColdRoomItemBtn?.addEventListener('click', () => {
    if (!Array.isArray(rateCard.coldRoomItems)) rateCard.coldRoomItems = [];
    rateCard.coldRoomItems.push({
      id: `cr-${Date.now()}`,
      code: String(rateCard.coldRoomItems.length + 1),
      name: 'New Cold Room Service',
      unit: 'Pallet',
      price: 25,
      note: '',
    });
    persistRateCardToStorageAndCloud();
    renderRateCardColdRoom();
    recalculateAndRender();
    showToast('Added Cold Room item');
  });
  dom.rateCardColdRoomBody?.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.crIdx);
    const field = e.target.dataset.crField;
    if (!Number.isInteger(idx) || !field || !rateCard.coldRoomItems?.[idx]) return;
    rateCard.coldRoomItems[idx][field] =
      field === 'price' ? sanitizePositive(e.target.value) : e.target.value;
    persistRateCardToStorageAndCloud();
    recalculateAndRender();
  });
  dom.rateCardColdRoomBody?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-cr-delete]');
    if (!delBtn || !rateCard.coldRoomItems) return;
    const idx = Number(delBtn.dataset.crDelete);
    if (rateCard.coldRoomItems[idx]?.isStorage) return;
    const [removed] = rateCard.coldRoomItems.splice(idx, 1);
    persistRateCardToStorageAndCloud();
    renderRateCardColdRoom();
    recalculateAndRender();
    showToast(`Removed "${removed?.name || 'item'}"`);
  });

  // Editable Zone / Poskod Custom Overrides
  dom.zoneOvPostcode?.addEventListener('input', (e) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 5);
    if (val.length === 5) {
      const hit = findZoneRate(val, rateCard.zoneOverrides || []);
      if (hit) {
        dom.zoneOvCity.value = hit.city;
        dom.zoneOvState.value = hit.state;
        dom.zoneOvP1.value = hit.price1t ?? '';
        dom.zoneOvP3.value = hit.price3t ?? '';
        dom.zoneOvP5.value = hit.price5t ?? '';
      }
    }
  });
  dom.zoneOverrideForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const postcode = dom.zoneOvPostcode.value.trim().padStart(5, '0');
    const city = dom.zoneOvCity.value.trim().toUpperCase();
    const state = dom.zoneOvState.value.trim().toUpperCase();
    if (!/^\d{5}$/.test(postcode) || !city || !state) {
      showToast('Enter a valid 5-digit poskod, bandar, and negeri.');
      return;
    }
    const p1 = dom.zoneOvP1.value === '' ? null : sanitizePositive(dom.zoneOvP1.value);
    const p3 = dom.zoneOvP3.value === '' ? null : sanitizePositive(dom.zoneOvP3.value);
    const p5 = dom.zoneOvP5.value === '' ? null : sanitizePositive(dom.zoneOvP5.value);
    if (!Array.isArray(rateCard.zoneOverrides)) rateCard.zoneOverrides = [];
    const existingIdx = rateCard.zoneOverrides.findIndex((o) => o.postcode === postcode);
    const entry = {
      postcode,
      city,
      state,
      price1t: p1,
      price3t: p3,
      price5t: p5,
      notCovered: p1 === null && p3 === null && p5 === null,
    };
    if (existingIdx >= 0) {
      rateCard.zoneOverrides[existingIdx] = entry;
    } else {
      rateCard.zoneOverrides.unshift(entry);
    }
    dom.zoneOverrideForm.reset();
    persistRateCardToStorageAndCloud();
    renderZoneOverrides();
    recalculateAndRender();
    showToast(`Saved custom zone rate for ${postcode} (${city})`);
  });
  dom.zoneOverridesList?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-zone-ov-del]');
    if (!delBtn || !Array.isArray(rateCard.zoneOverrides)) return;
    const [removed] = rateCard.zoneOverrides.splice(Number(delBtn.dataset.zoneOvDel), 1);
    persistRateCardToStorageAndCloud();
    renderZoneOverrides();
    recalculateAndRender();
    showToast(`Removed override for ${removed?.postcode || 'zone'}`);
  });

  // Editable Container Price List
  dom.addContainerBtn.addEventListener('click', () => {
    if (!Array.isArray(rateCard.containers)) rateCard.containers = [];
    rateCard.containers.push({
      id: `cont-${Date.now()}`,
      name: '20ft Reefer Container',
      shortName: '20ft Reefer',
      dimensions: '6.06 × 2.44 × 2.59 m',
      rentalPrice: 3500,
      purchasePrice: 38000,
      kvTransportFee: 5000,
    });
    persistRateCardToStorageAndCloud();
    renderRateCardContainers();
    recalculateAndRender();
    showToast('Added new container item');
  });
  dom.rateCardContainersBody.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.cIdx);
    const field = e.target.dataset.cField;
    if (!Number.isInteger(idx) || !field || !rateCard.containers?.[idx]) return;
    if (field === 'name' || field === 'dimensions') {
      rateCard.containers[idx][field] = e.target.value;
      if (field === 'name') rateCard.containers[idx].shortName = e.target.value.slice(0, 12);
    } else {
      rateCard.containers[idx][field] = sanitizePositive(e.target.value);
    }
    persistRateCardToStorageAndCloud();
    recalculateAndRender();
  });
  dom.rateCardContainersBody.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-c-delete]');
    if (!delBtn || !rateCard.containers || rateCard.containers.length <= 1) return;
    const [removed] = rateCard.containers.splice(Number(delBtn.dataset.cDelete), 1);
    persistRateCardToStorageAndCloud();
    renderRateCardContainers();
    recalculateAndRender();
    showToast(`Removed "${removed?.name || 'container'}"`);
  });
  dom.containerRuleInputs.forEach((input) => {
    const handler = () => {
      const key = input.dataset.crule;
      if (!rateCard.containerRules) rateCard.containerRules = {};
      rateCard.containerRules[key] =
        key === 'rentalBillingMode' ? input.value : sanitizePositive(input.value);
      if (key === 'rentalBillingMode') {
        calcState.rentalBillingMode = input.value;
        dom.billingModeBtns.forEach((b) =>
          b.classList.toggle('active', b.dataset.billingMode === calcState.rentalBillingMode)
        );
      }
      persistRateCardToStorageAndCloud();
      recalculateAndRender();
    };
    input.addEventListener('input', handler);
    input.addEventListener('change', handler);
  });

  // Editable Services & Suggested Add-Ons
  dom.addCustomServiceBtn.addEventListener('click', () => {
    if (!Array.isArray(rateCard.services)) rateCard.services = [];
    rateCard.services.push({
      id: `svc-${Date.now()}`,
      name: 'New Add-On Service',
      description: 'Custom service charge',
      chargeType: 'flat',
      rate: 50,
      unit: 'unit',
      step: 1,
    });
    persistRateCardToStorageAndCloud();
    renderRateCardServices();
    recalculateAndRender();
    showToast('Added new custom add-on option');
  });
  dom.suggestedServicesList.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-add-suggested]');
    if (!chip) return;
    const pool = [...DEFAULT_SERVICES, ...SUGGESTED_SERVICES];
    const preset = pool.find((s) => s.id === chip.dataset.addSuggested);
    if (!preset) return;
    if (!Array.isArray(rateCard.services)) rateCard.services = [];
    rateCard.services.push({ ...preset });
    persistRateCardToStorageAndCloud();
    renderRateCardServices();
    recalculateAndRender();
    showToast(`Added "${preset.name}" to calculator`);
  });
  dom.rateCardServicesBody.addEventListener('input', (e) => {
    const idx = Number(e.target.dataset.sIdx);
    const field = e.target.dataset.sField;
    if (!Number.isInteger(idx) || !field || !rateCard.services?.[idx]) return;
    rateCard.services[idx][field] =
      field === 'rate' ? sanitizePositive(e.target.value) : e.target.value;
    persistRateCardToStorageAndCloud();
    recalculateAndRender();
  });
  dom.rateCardServicesBody.addEventListener('change', (e) => {
    const idx = Number(e.target.dataset.sIdx);
    const field = e.target.dataset.sField;
    if (field !== 'chargeType' || !rateCard.services?.[idx]) return;
    rateCard.services[idx].chargeType = e.target.value;
    if (e.target.value === 'stepper' && !rateCard.services[idx].unit) {
      rateCard.services[idx].unit = 'unit';
    }
    const svcId = rateCard.services[idx].id;
    if (calcState.serviceValues && svcId in calcState.serviceValues) {
      delete calcState.serviceValues[svcId];
    }
    persistRateCardToStorageAndCloud();
    renderRateCardServices();
    recalculateAndRender();
  });
  dom.rateCardServicesBody.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-s-delete]');
    if (!delBtn || !rateCard.services) return;
    const [removed] = rateCard.services.splice(Number(delBtn.dataset.sDelete), 1);
    if (removed && calcState.serviceValues) delete calcState.serviceValues[removed.id];
    persistRateCardToStorageAndCloud();
    renderRateCardServices();
    recalculateAndRender();
    showToast(`Removed "${removed?.name || 'option'}"`);
  });

  // Global Rules & Company
  dom.ruleInputs.forEach((input) => {
    input.addEventListener('input', () => {
      rateCard.rules[input.dataset.rule] = sanitizePositive(input.value);
      persistRateCardToStorageAndCloud();
      renderDynamicRuleLabels();
      recalculateAndRender();
    });
  });
  dom.companyInputs.forEach((input) => {
    input.addEventListener('input', () => {
      rateCard.company[input.dataset.company] = input.value;
      persistRateCardToStorageAndCloud();
      renderDynamicRuleLabels();
      renderPriceListTab();
    });
  });
  dom.exportRatesBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(rateCard, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coldtruck-express-price-list-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported rate card JSON');
  });
  dom.importRatesInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.vehicles) || parsed.vehicles.length === 0) {
        throw new Error('Invalid');
      }
      rateCard = {
        company: { ...rateCard.company, ...(parsed.company || {}) },
        vehicles: parsed.vehicles,
        rules: { ...rateCard.rules, ...(parsed.rules || {}) },
        services: Array.isArray(parsed.services) ? parsed.services : rateCard.services,
        containers: Array.isArray(parsed.containers) ? parsed.containers : rateCard.containers,
        containerRules: { ...(rateCard.containerRules || {}), ...(parsed.containerRules || {}) },
        coldRoomItems: Array.isArray(parsed.coldRoomItems) && parsed.coldRoomItems.length > 0
          ? parsed.coldRoomItems
          : rateCard.coldRoomItems,
        zoneOverrides: Array.isArray(parsed.zoneOverrides)
          ? parsed.zoneOverrides
          : rateCard.zoneOverrides || [],
      };
      persistRateCardToStorageAndCloud();
      renderRateCardTab();
      renderDynamicRuleLabels();
      recalculateAndRender();
      showToast('Imported rate card!');
    } catch {
      showToast('Failed to import JSON.');
    } finally {
      e.target.value = '';
    }
  });
  dom.resetRatesBtn.addEventListener('click', () => {
    rateCard = resetRateCardStorage();
    persistRateCardToStorageAndCloud();
    renderRateCardTab();
    renderDynamicRuleLabels();
    recalculateAndRender();
    showToast('Restored default price list & rates');
  });

  // ==================== SAVED QUOTES EVENTS ====================
  dom.savedQuotesList.addEventListener('click', (e) => {
    const loadBtn = e.target.closest('[data-quote-load]');
    if (loadBtn) {
      const found = savedQuotes.find((q) => q.id === loadBtn.dataset.quoteLoad);
      if (!found) return;
      const loaded = JSON.parse(JSON.stringify(found.input));
      ensureDropPoints(loaded);
      if (!loaded.serviceValues) {
        loaded.serviceValues = {
          manpower: loaded.loadersCount || 0,
          waiting: loaded.waitingHours || 0,
          tailgate: Boolean(loaded.tailgate),
          pallet_jack: Boolean(loaded.palletJack),
          cold_chain: Boolean(loaded.coldChain),
          special_handling: Boolean(loaded.specialHandling),
        };
      }
      calcState = loaded;
      lastRouteGeometry = null;
      syncCalcInputsFromState();
      switchTab('calculator');
      resolveRouteDistances({ allowOnline: true, updateTolls: false });
      showToast(`Loaded ${found.quoteNumber}`);
      return;
    }

    const copyBtn = e.target.closest('[data-quote-copy]');
    if (copyBtn) {
      const found = savedQuotes.find((q) => q.id === copyBtn.dataset.quoteCopy);
      if (!found) return;
      const computed = getActiveQuote(found.input);
      const msg = buildWhatsAppSummary(
        buildCalculatorInput(found.input),
        computed,
        rateCard.company,
        found.quoteNumber
      );
      copyTextSafe(msg, `Copied ${found.quoteNumber} for WhatsApp`);
      return;
    }

    const delBtn = e.target.closest('[data-quote-delete]');
    if (delBtn) {
      const targetId = delBtn.dataset.quoteDelete;
      const target = savedQuotes.find((q) => q.id === targetId);
      if (target?.isCloud && cloudSession) {
        deleteCloudQuote(targetId)
          .then(() => {
            savedQuotes = savedQuotes.filter((q) => q.id !== targetId);
            renderSavedQuotes();
            showToast('Quote deleted from cloud');
          })
          .catch((err) => showToast(`Delete failed: ${err?.message || 'Permission denied'}`));
      } else {
        savedQuotes = savedQuotes.filter((q) => q.id !== targetId);
        saveQuotesList(savedQuotes);
        renderSavedQuotes();
        showToast('Quote deleted');
      }
    }
  });
  dom.clearQuotesBtn.addEventListener('click', async () => {
    if (savedQuotes.length === 0) return;
    if (cloudSession && currentMembership?.role === 'owner') {
      try {
        await Promise.all(savedQuotes.filter((q) => q.isCloud).map((q) => deleteCloudQuote(q.id)));
      } catch (err) {
        showToast(`Could not clear all cloud quotes: ${err?.message}`);
      }
    }
    savedQuotes = [];
    saveQuotesList(savedQuotes);
    renderSavedQuotes();
    showToast('Cleared quote history');
  });

  // ==================== CLOUD AUTH & TEAM ACCESS EVENTS ====================
  dom.openAuthBtn.addEventListener('click', () => openAuthModal({ mode: 'signin' }));
  dom.closeAuthModalBtn.addEventListener('click', () => {
    dom.authModal.classList.add('hidden');
    if (window.location.hash.startsWith('#invite=')) {
      history.replaceState(null, '', window.location.pathname);
    }
  });
  dom.authModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setAuthModalMode(btn.dataset.authMode));
  });
  dom.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    dom.authErrorMsg.classList.add('hidden');
    dom.authSuccessMsg.classList.add('hidden');
    dom.authSubmitBtn.disabled = true;

    const email = dom.authEmailInput.value.trim();
    const password = dom.authPasswordInput.value;
    const name = dom.authNameInput.value.trim();

    try {
      if (authModalMode === 'signup') {
        const data = await signUpCloud({ email, password, name });
        if (data?.session) {
          dom.authModal.classList.add('hidden');
          if (window.location.hash.startsWith('#invite=')) {
            history.replaceState(null, '', window.location.pathname);
          }
          await syncFromCloudAfterAuth(data.session);
          showToast(`Welcome! Signed in as ${currentMembership?.role || 'member'}`);
        } else {
          dom.authSuccessMsg.textContent =
            'Account created! Please check your email inbox to confirm your address, then sign in.';
          dom.authSuccessMsg.classList.remove('hidden');
        }
      } else {
        const data = await signInCloud({ email, password });
        dom.authModal.classList.add('hidden');
        if (window.location.hash.startsWith('#invite=')) {
          history.replaceState(null, '', window.location.pathname);
        }
        await syncFromCloudAfterAuth(data.session);
        showToast(`Signed in as ${currentMembership?.name || email}`);
      }
    } catch (err) {
      dom.authErrorMsg.textContent = err?.message || 'Authentication failed. Please try again.';
      dom.authErrorMsg.classList.remove('hidden');
    } finally {
      dom.authSubmitBtn.disabled = false;
    }
  });

  dom.signOutBtn.addEventListener('click', async () => {
    await signOutCloud();
    await syncFromCloudAfterAuth(null);
    showToast('Signed out');
  });

  dom.activeUserPill.addEventListener('click', () => {
    const perms = getUserPermissions(getEffectiveUser());
    if (perms.canManageTeam) {
      switchTab('access');
    } else {
      showToast(`Signed in as ${getEffectiveUser().name}`);
    }
  });
  dom.returnOwnerBtn.addEventListener('click', () => {
    previewMemberOverride = null;
    renderTeamAccessTab();
    showToast('Returned to Owner view');
  });

  dom.inviteMemberForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = dom.inviteNameInput.value.trim();
    const email = dom.inviteEmailInput.value.trim().toLowerCase();
    const contact = dom.inviteContactInput.value.trim() || email;
    const role = dom.inviteRoleSelect.value;
    if (!name || !email) return;

    try {
      const created = await inviteCloudMember({
        name,
        email,
        contact,
        role,
        inviteCode: generateInviteCode(),
        invitedBy: cloudSession?.user?.id,
      });
      cloudTeamMembers.push(created);
      renderTeamAccessTab();

      latestInvitedMember = created;
      dom.latestInviteName.textContent = `${created.name} (${ROLES[role].label})`;
      dom.latestInviteUrlInput.value = buildInviteUrl(
        created,
        rateCard.company.name,
        PUBLIC_APP_URL
      );
      dom.latestInviteBox.classList.remove('hidden');

      dom.inviteNameInput.value = '';
      dom.inviteEmailInput.value = '';
      dom.inviteContactInput.value = '';
      showToast(`☁ Invited ${created.name} — share link to activate on any device!`);
    } catch (err) {
      showToast(`Invite failed: ${err?.message || 'Email may already be invited'}`);
    }
  });

  dom.copyInviteLinkBtn.addEventListener('click', () => {
    if (dom.latestInviteUrlInput.value) {
      copyTextSafe(dom.latestInviteUrlInput.value, 'Invite link copied!');
    }
  });
  dom.copyInviteWaBtn.addEventListener('click', () => {
    if (!latestInvitedMember) return;
    const url = buildInviteUrl(
      latestInvitedMember,
      rateCard.company.name,
      PUBLIC_APP_URL
    );
    const roleLabel = ROLES[latestInvitedMember.role]?.label || 'Member';
    const msg = `Hi ${latestInvitedMember.name}, you've been invited to *${rateCard.company.name}* as *${roleLabel}*.\n\nOpen this link on your phone or computer and create a password with *${latestInvitedMember.email}*:\n${url}\n\nAccess Code: ${latestInvitedMember.invite_code || latestInvitedMember.inviteCode}`;
    copyTextSafe(msg, 'WhatsApp invite copied!');
  });

  dom.teamMembersTableBody.addEventListener('change', async (e) => {
    const memberId = e.target.dataset.memberRole;
    if (!memberId) return;
    try {
      const updated = await updateCloudMember(memberId, { role: e.target.value });
      cloudTeamMembers = cloudTeamMembers.map((m) => (m.id === memberId ? updated : m));
      renderTeamAccessTab();
      showToast(`☁ Updated ${updated.name} to ${ROLES[updated.role].label}`);
    } catch (err) {
      showToast(`Role update failed: ${err?.message}`);
      renderTeamAccessTab();
    }
  });

  dom.teamMembersTableBody.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-member-copy-link]');
    if (copyBtn) {
      const member = cloudTeamMembers.find((m) => m.id === copyBtn.dataset.memberCopyLink);
      if (member) {
        copyTextSafe(
          buildInviteUrl(member, rateCard.company.name, PUBLIC_APP_URL),
          `Invite link copied for ${member.name}`
        );
      }
      return;
    }
    const previewBtn = e.target.closest('[data-member-preview]');
    if (previewBtn) {
      const member = cloudTeamMembers.find((m) => m.id === previewBtn.dataset.memberPreview);
      if (!member) return;
      previewMemberOverride = member;
      renderTeamAccessTab();
      showToast(`Previewing UI as ${member.name} (${ROLES[member.role].label})`);
      return;
    }
    const toggleBtn = e.target.closest('[data-member-toggle]');
    if (toggleBtn) {
      const member = cloudTeamMembers.find((m) => m.id === toggleBtn.dataset.memberToggle);
      if (!member) return;
      const nextStatus = member.status === 'suspended' ? 'active' : 'suspended';
      try {
        const updated = await updateCloudMember(member.id, { status: nextStatus });
        cloudTeamMembers = cloudTeamMembers.map((m) => (m.id === member.id ? updated : m));
        renderTeamAccessTab();
        showToast(`☁ ${updated.name} is now ${updated.status}`);
      } catch (err) {
        showToast(`Update failed: ${err?.message}`);
      }
      return;
    }
    const remBtn = e.target.closest('[data-member-remove]');
    if (remBtn) {
      const id = remBtn.dataset.memberRemove;
      try {
        await deleteCloudMember(id);
        cloudTeamMembers = cloudTeamMembers.filter((m) => m.id !== id);
        renderTeamAccessTab();
        showToast('☁ Member removed');
      } catch (err) {
        showToast(`Remove failed: ${err?.message}`);
      }
    }
  });

  // ==================== FEEDBACK & GITHUB ISSUES EVENTS ====================
  dom.feedbackTypeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      feedbackType = btn.dataset.fbType;
      dom.feedbackTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  dom.refreshIssuesBtn.addEventListener('click', () => loadGithubIssues());

  // Screenshot file picker, drag-and-drop & clipboard paste
  dom.feedbackFilesInput.addEventListener('change', (e) => {
    if (e.target.files?.length) addFeedbackFiles(e.target.files);
    e.target.value = '';
  });

  dom.screenshotDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.screenshotDropzone.classList.add('dragover');
  });
  dom.screenshotDropzone.addEventListener('dragleave', () => {
    dom.screenshotDropzone.classList.remove('dragover');
  });
  dom.screenshotDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.screenshotDropzone.classList.remove('dragover');
    if (e.dataTransfer?.files?.length) addFeedbackFiles(e.dataTransfer.files);
  });

  document.addEventListener('paste', (e) => {
    const feedbackPanel = document.getElementById('tab-feedback');
    if (!feedbackPanel?.classList.contains('active')) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((it) => it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imageFiles.length > 0) {
      addFeedbackFiles(imageFiles);
      showToast(`Pasted ${imageFiles.length} screenshot${imageFiles.length > 1 ? 's' : ''}`);
    }
  });

  dom.feedbackThumbnails.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-att]');
    if (!btn) return;
    const id = btn.dataset.removeAtt;
    const found = feedbackAttachments.find((a) => a.id === id);
    if (found) URL.revokeObjectURL(found.previewUrl);
    feedbackAttachments = feedbackAttachments.filter((a) => a.id !== id);
    renderFeedbackThumbnails();
  });

  dom.feedbackForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      type: feedbackType,
      priority: dom.feedbackPrioritySelect.value,
      title: dom.feedbackTitleInput.value.trim(),
      description: dom.feedbackDescInput.value.trim(),
      reporterName: dom.feedbackNameInput.value.trim() || currentMembership?.name || 'Anonymous',
      reporterContact: dom.feedbackContactInput.value.trim() || currentMembership?.email || '',
      pageUrl: window.location.href,
      screenshotUrls: [],
    };

    if (!payload.title || !payload.description) return;

    dom.feedbackSubmitBtn.disabled = true;
    dom.feedbackResultBox.classList.add('hidden');

    try {
      // Upload attached screenshots to Supabase Storage first
      if (feedbackAttachments.length > 0) {
        dom.feedbackSubmitBtn.textContent = `Uploading ${feedbackAttachments.length} photo${feedbackAttachments.length > 1 ? 's' : ''}…`;
        const uploadedUrls = [];
        for (const att of feedbackAttachments) {
          const url = await uploadIssueScreenshot(att.file);
          uploadedUrls.push(url);
        }
        payload.screenshotUrls = uploadedUrls;
      }

      dom.feedbackSubmitBtn.textContent = 'Submitting to GitHub…';

      const res = await fetch('/api/github-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const isJson = res.headers.get('content-type')?.includes('application/json');
      const data = isJson ? await res.json() : null;

      if (res.ok && data?.created) {
        dom.feedbackResultBox.innerHTML = `
          <div class="latest-invite-title">
            ✅ Created GitHub Issue <strong>#${data.number}</strong>${payload.screenshotUrls.length > 0 ? ` with ${payload.screenshotUrls.length} screenshot(s)` : ''}!
          </div>
          <div class="invite-link-row">
            <a href="${escapeHtml(data.url)}" target="_blank" rel="noopener noreferrer" class="btn-lala-primary sm" style="text-decoration:none;">View Issue #${data.number} on GitHub ↗</a>
          </div>
        `;
        dom.feedbackResultBox.classList.remove('hidden');
        dom.feedbackTitleInput.value = '';
        dom.feedbackDescInput.value = '';
        clearFeedbackAttachments();
        showToast(`Created GitHub Issue #${data.number}!`);
        loadGithubIssues();
        return;
      }

      const fallbackUrl =
        data?.prefillUrl || buildFallbackGithubIssueUrl(payload);
      dom.feedbackResultBox.innerHTML = `
        <div class="latest-invite-title">
          <strong>Your GitHub issue${payload.screenshotUrls.length > 0 ? ` (with ${payload.screenshotUrls.length} uploaded photo${payload.screenshotUrls.length > 1 ? 's' : ''})` : ''} is ready!</strong>
          ${data?.needsToken ? '<br><small style="color:var(--ink-secondary);">Owner tip: Add <code>GITHUB_ISSUES_TOKEN</code> in Vercel Environment Variables to post directly with 1 click (no GitHub login needed).</small>' : ''}
        </div>
        <div class="invite-link-row">
          <a href="${escapeHtml(fallbackUrl)}" target="_blank" rel="noopener noreferrer" class="btn-lala-primary sm" style="text-decoration:none;">Open &amp; Create Issue on GitHub ↗</a>
        </div>
      `;
      dom.feedbackResultBox.classList.remove('hidden');
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
      showToast('Opened pre-filled GitHub Issue');
    } catch (err) {
      const fallbackUrl = buildFallbackGithubIssueUrl(payload);
      dom.feedbackResultBox.innerHTML = `
        <div class="latest-invite-title">
          ${err?.message ? `<span style="color:var(--danger);">${escapeHtml(err.message)}</span><br>` : ''}
          Ready to post on GitHub:
        </div>
        <div class="invite-link-row">
          <a href="${escapeHtml(fallbackUrl)}" target="_blank" rel="noopener noreferrer" class="btn-lala-primary sm" style="text-decoration:none;">Open &amp; Create Issue on GitHub ↗</a>
        </div>
      `;
      dom.feedbackResultBox.classList.remove('hidden');
    } finally {
      dom.feedbackSubmitBtn.disabled = false;
      dom.feedbackSubmitBtn.textContent = 'Submit to GitHub Issues';
    }
  });
}

// ==================== BOOT ====================
async function init() {
  routeMap = new InteractiveRouteMap(dom.routeMapContainer, {
    onPinDragEnd: handleMapPinDrag,
  });
  renderPresets();
  renderRateCardTab();
  renderSavedQuotes();
  renderTeamAccessTab();
  renderPriceListTab();
  bindEvents();
  syncCalcInputsFromState();
  resolveRouteDistances({ allowOnline: true, updateTolls: false });

  // Cloud initialization: load live rate card & restore session
  await loadInitialCloudRateCard();
  const initialSession = await getCloudSession();
  await syncFromCloudAfterAuth(initialSession);
  onCloudAuthChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') {
      syncFromCloudAfterAuth(session);
    }
  });
  checkIncomingInviteHash();
}

init();
