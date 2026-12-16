# LeadMind AI — Project Overview

## Product Identity
- **Name**: LeadMind AI
- **Domain**: Residential real estate sales in Hyderabad, India
- **Demo Company**: **UrbanNest Realty** (100% fictional demonstration data; clearly labeled across UI and API)
- **Category**: Memory-powered AI sales lead management and intelligent follow-up agent

## Core Product Statement
> "We are not building a system that sends more follow-up messages. We are building a system that knows why, when and how to follow up with each individual prospect."

## Business Scenario
UrbanNest Realty has 5 fictional sales executives and handles ~100–150 enquiries per week across website forms, property listing portals, advertising campaigns, WhatsApp, and manual sales-team entry.

### Featured Fictional Prospects
1. **Arjun Rao** — 3 BHK, Gachibowli (evolves to Kokapet in demo), ₹85 lakh, 30-day timeline, wants a property visit.
2. **Priya Nair** — 2 BHK, Kondapur, initial ₹70 lakh revised to ₹75 lakh, wants payment plans & metro connectivity, prefers WhatsApp over frequent calls, postponed visit to Saturday.
3. **Karthik Reddy** — 3 BHK, Financial District, ₹1.1 crore, focused on road connectivity and possession dates.

## Hackathon Requirements
- **Hindsight by Vectorize** is the persistent contextual memory engine (retain, recall, reflect).
- **PostgreSQL** remains the authoritative transactional database; Hindsight never replaces structured CRM storage.
- **Band AI Desktop** workflow is documented in `DEVELOPMENT_GUIDE.md`.
- Every external dependency failure (Hindsight or LLM) is reported honestly — no fabricated memory successes or fake AI calls.
