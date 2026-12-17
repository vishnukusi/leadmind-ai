# LeadMind AI — Product Overview

## Product in one sentence

LeadMind AI is a persistent-memory AI sales follow-up agent that helps real-estate teams remember buyer context, understand changing requirements, and prepare the next useful action.

## Intended users

- **Sales executives:** need a reliable view of buyer preferences, prior conversations, promises, and next actions.
- **Sales managers:** need visibility into lead progress, pending follow-ups, and human escalations.
- **Workspace administrators:** manage users, properties, workspace settings, and connected services.

## Core user journey

### 1. Capture a buyer enquiry

A buyer shares property requirements such as preferred location, budget, bedrooms, purchase timeline, and concerns. The CRM stores validated structured fields.

### 2. Preserve conversational context

Relevant conversation details—preferences, objections, commitments, and discussion context—are retained in the buyer's Hindsight memory bank when the integration is enabled.

### 3. Understand requirement changes

When the buyer changes a preference, the backend validates the structured update and records its evolution. The previous value is not silently erased from the audit history.

### 4. Prepare grounded property matches

The matcher evaluates the buyer's current requirements against the configured property catalogue. Results should communicate price ranges and mismatches honestly; they should not invent inventory.

### 5. Prepare follow-ups

The follow-up workflow uses the available buyer context and policy constraints. Actions requiring approval remain gated for human review.

### 6. Hand off to a person

When the conversation needs a human advisor, LeadMind prepares a briefing that carries forward current requirements, changes, pending promises, and relevant recalled context.

## Product principles

1. **Continuity over volume:** a useful follow-up depends on context, not message count.
2. **Structured truth plus contextual memory:** PostgreSQL and Hindsight have distinct responsibilities.
3. **Grounded recommendations:** recommendations must come from the configured property catalogue.
4. **Human control:** follow-ups and escalations retain appropriate approval and handoff points.
5. **Honest system status:** provider failures and simulated integrations must be visible.
6. **Privacy by design:** tenant boundaries and prospect-specific memory isolation are fundamental.

## Demo scope and limitations

The UrbanNest Realty workspace and its buyer/property records are fictional demonstration data. The inbox is simulated unless a real messaging provider is separately configured and verified. Live AI capabilities depend on the runtime's Hindsight and LLM configuration. Hosted staging availability does not by itself prove that those integrations are connected.

## Success criteria for the demo

A successful demonstration should make these outcomes visible:
- A buyer requirement is captured.
- A later change is recognized and historically preserved.
- Relevant context is recalled across interactions.
- A property match is grounded in catalogue data.
- A follow-up is prepared with policy/approval controls.
- A human advisor receives a useful handoff briefing.
