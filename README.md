# ColdTruck Express — Transport & Container Price Calculator (MYR)

A Lalamove/Grab-style web application for calculating **lorry delivery** and **container rental / purchase** prices in **MYR (RM)** and **kilometers (km)**.

## Features

- **Lorry Delivery Mode**: Choose from lorry-only sizes (`1-Ton 10ft`, `3-Ton 14ft`, `5-Ton 17ft`, `10-Ton 24ft`) with live RM comparison prices on every card, inline `RM/km` quick editing, weight/pallet capacity meters, and 1-click overload upgrades.
- **Container Rental & Purchase Mode**: Pre-loaded with `20ft` and `40ft` container rental (minimum 6 months, per-month or per-term billing), container purchase, Klang Valley Delivery & Pickup (`RM 5,000`), Outstation distance surcharge, and Self-Collect.
- **Grab-Style Multi-Drop & Interactive Street Map**: Stack multiple drop points (`Drop 1 → Drop 2 → Drop 3…`), search any address/building/postcode in Malaysia with live autocomplete, view real road-following routes on OpenStreetMap / Satellite tiles, and drag numbered pins directly on the map.
- **Unified Official Price List**: Live-linked **Price List** tab showing all container, lorry, and add-on rates with 1-click **Quote →** shortcuts, WhatsApp copy, and Print/PDF.
- **Editable Rate Card & Add-Ons**: Add, edit, or remove lorry sizes, container items, and manpower/additional service options (including 1-click suggested add-ons), plus JSON import/export.
- **Custom Price Adjustments & Team Access**: Add custom charges/rebates or override the agreed final total, save quotation history, and invite team members or customers with role-based permissions (`Owner / Admin`, `Dispatcher / Sales`, `Customer / Viewer`).

## Run Locally

```bash
python3 -m http.server 8091
```

Open `http://localhost:8091` in your browser.

## Run Unit Tests

```bash
node --test tests/calculator.test.js
```
