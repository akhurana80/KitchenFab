# Pickup & Dine-In Feature — Spec & Market Assessment

## Overview

Kitchen introduces two order modes that no Indian food aggregator currently offers at scale: **Pickup at Counter** and **Dine-In with in-app ordering and payment**. This document covers the full product spec, business logic, and competitive positioning.

---

## Feature 1: Pickup at Counter

### User Flow

| Step | Action | Payment |
|---|---|---|
| 1 | Checkout → select Pickup at Counter → place order | No payment (status: created) |
| 2 | Restaurant accepts the order | 25% deposit charged in-app (status: accepted) |
| 3 | Customer taps "I'm on my way" (10 min from restaurant) | No charge — kitchen starts |
| 4 | Restaurant gets push notification → starts preparation | — |
| 5 | Customer arrives → taps "I have arrived" | Remaining 75% charged; status: picked_up |
| 6 | Restaurant hands over food | Done |
| **No-show** | Customer doesn't arrive within 45 min of "I'm on my way" | 25% deposit fully forfeited |

### Key Rules
- No delivery fee for pickup orders
- Order is placed with no charge; the **25% deposit is taken only after the restaurant accepts** — a reject never charges the customer (mirrors dine-in)
- Remaining 75% paid at the counter on arrival
- Kitchen starts prep only on "I'm on my way" notification — food is hot on arrival
- 45-min no-show window protects the restaurant from wasted prep
- `picked_up` is the terminal status for pickup (no separate "delivered")

---

## Feature 2: Dine-In

### User Flow

| Step | Action | Payment |
|---|---|---|
| 1 | Checkout → select Dine-In → enter party size | — |
| 2 | Order placed | No payment |
| 3 | Restaurant gets push notification (table confirmation request) | — |
| 4a | No response in 15 min | Auto-cancelled, no charge |
| 4b | Restaurant declines | Cancelled, customer notified, no charge |
| 4c | Restaurant confirms table | Customer gets push notification to pay deposit |
| 5 | Customer pays 50% deposit in-app | Table held — kitchen does NOT prep yet |
| 6 | Customer arrives → taps "I have arrived" | Kitchen starts preparation |
| 7a | No table within 15 min of arrival | Customer can cancel → full deposit refund |
| 7b | Table ready | Restaurant sends push "Table Ready" → customer taps "Accept Table" |
| 8 | Restaurant adds any extra items to bill (in restaurant app) | — |
| 9 | Restaurant taps "Send Bill" | Customer gets push notification with full bill |
| 10 | Customer pays remaining 50% in-app | Done |
| **Auto-charge** | Customer doesn't pay after 15 min | Auto-charge card; if fails → push notification "Pay Now" + 30 min window |
| **No-show** | Customer pays deposit but never taps "I have arrived" within 3 hours | 50% of deposit refunded, 50% kept by restaurant |

### Key Rules
- Kitchen prep starts at "I have arrived" — not at deposit — so food is always fresh
- If restaurant fails to seat customer within 15 min of arrival → **full refund** (restaurant's fault)
- If customer no-shows after deposit → **50/50 split** (customer's fault, restaurant compensated)
- Restaurant can add extra at-table items before sending final bill
- Remaining 50% auto-charged 15 min after bill is sent if customer doesn't pay

---

## Business Logic Summary

| Scenario | Fault | Refund Policy |
|---|---|---|
| Restaurant doesn't confirm in 15 min | Restaurant | Full refund, no charge |
| Restaurant declines table request | Restaurant | Full refund, no charge |
| Customer pays deposit, never arrives (3 hrs) | Customer | 50% of deposit back, 50% kept by restaurant |
| Customer arrives, no table for 15 min, cancels | Restaurant | Full deposit refund |
| Customer doesn't pay remaining 50% after bill | Customer | Auto-charge after 15 min |

---

## Competitive Market Assessment

### What Zomato and Swiggy Offer Today
- **Zomato Dine-Out**: restaurant discovery + pre-negotiated discounts + table booking via a separate flow. Cannot order food in advance for dine-in.
- **Swiggy Dine-Out**: cashback deals on dine-in. No pre-ordering.
- **Neither aggregator** has pickup-at-counter ordering. Customers must use individual restaurant apps (Starbucks, McDonald's, Domino's) for that.

### Feature Comparison

| Feature | Zomato | Swiggy | Kitchen |
|---|---|---|---|
| Delivery | ✓ | ✓ | ✓ |
| Pickup at counter (any restaurant) | ✗ | ✗ | ✓ |
| Pre-order for pickup with hot food guarantee | ✗ | ✗ | ✓ |
| No delivery fee on pickup | ✗ | ✗ | ✓ |
| Dine-in food pre-ordering via aggregator | ✗ | ✗ | ✓ |
| In-app payment at table | ✗ | ✗ | ✓ |
| No-show protection for restaurants | ✗ | ✗ | ✓ |
| Deposit-based table hold | ✗ | ✗ | ✓ |

### Pickup at Counter — Strong Competitive Edge

Nobody does this at aggregator scale in India. The only apps with pickup are single-brand (McDonald's, Starbucks, Domino's). Kitchen is the first aggregator where you can pre-order from any restaurant and pick up.

**Customer pain points solved:**
- Office lunch crowd — order from desk, walk over during break, food is ready and hot
- No delivery fee saves ₹39–49 per order
- No uncertainty waiting at the restaurant
- 10-min notify means food is fresh, not sitting under a heat lamp

**Restaurant benefit:** No driver coordination, no delivery packaging. Food goes directly counter to customer. Restaurants often prefer this.

### Dine-In — Potential Category-Defining Feature

No food aggregator in India has integrated dine-in ordering. Kitchen would be the first platform where a customer can book a table, pre-order food, pay, and settle the bill entirely in-app for a sit-down meal at any partnered restaurant.

Globally, the closest comparison is Toast (US restaurant POS system) — but that is the restaurant's own system, not a multi-restaurant aggregator. Kitchen would be doing something no major aggregator has cracked.

**Additional benefits:**
- Restaurants can plan kitchen capacity because orders come in before customer arrival
- No awkward bill-splitting, no waiting for the check, no card machine at the table
- Deposit system eliminates no-show problem that costs restaurants revenue

### The Moat

Zomato and Swiggy can copy this. They have the engineering teams, restaurant relationships, and capital to build it within 6–12 months once they see traction.

**The edge comes from being first and building restaurant habit.** Once restaurants are trained on the Kitchen workflow for pickup and dine-in, switching costs are real. The moat is not the feature itself — it is the restaurant network that adopts it first.

### Bottom Line

Pickup launches faster, proves the concept, and generates immediate customer goodwill. Dine-in is the bigger bet — but if it works, it is genuinely something no Indian food aggregator has. That is rare.

Both features together position Kitchen as the only platform serving customers across all three dining occasions: **delivery, pickup, and dine-in** — from a single app, with a single wallet, across every partnered restaurant.
