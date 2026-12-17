# HackWithHyderabad 4.0 — Submission Guide

**Team:** Meelos  
**Project:** LeadMind AI  
**Demo business:** UrbanNest Realty (fictional Hyderabad real-estate dataset)

This document organizes the materials needed for the final hackathon submission. It is a preparation guide, not proof that any external post, article, video, or form has been published or submitted.

## Project summary

LeadMind AI is a persistent-memory AI sales follow-up agent for residential real-estate teams. It preserves relevant buyer context across conversations, tracks requirement changes, prepares property matches and follow-ups, and gives human sales representatives a contextual handoff.

Its central design distinction is that PostgreSQL remains the authoritative source for structured CRM state while Hindsight stores and retrieves conversational context.

## Problem

Real-estate buyers often share requirements across multiple interactions. Budgets, locations, property configurations, and timelines can change. Without continuity, buyers repeat information, salespeople miss commitments, and handoffs lose context.

## Solution

LeadMind AI combines:
- A CRM dashboard for leads, conversations, properties, follow-ups, handoffs, analytics, and settings.
- Persistent contextual memory through Hindsight.
- LLM-backed conversation understanding through a provider abstraction (Groq in the documented demo configuration).
- Deterministic property matching against the configured catalogue.
- Follow-up approval and contact-policy safeguards.
- Human handoff briefings.

## Judge-facing differentiator

The key demonstration is a buyer requirement changing from Gachibowli to Kokapet. LeadMind should preserve the earlier context, recall the updated preference in a later interaction, and use it to prepare a grounded next action. The demonstration should show both the memory operation and the resulting change in the CRM/workflow.

## Architecture summary

- **Frontend:** Next.js 15, React 19, TypeScript.
- **Backend:** FastAPI modular monolith.
- **System of record:** PostgreSQL 16.
- **Persistent memory:** Hindsight Cloud (when configured and verified).
- **LLM:** Groq through an OpenAI-compatible provider abstraction (when configured and verified).
- **Background processing:** separate worker for scheduled follow-ups/outbound work.

See [Architecture](ARCHITECTURE.md) and [Hindsight Memory Design](HINDSIGHT_MEMORY_DESIGN.md) for detail.

## Required submission assets

Fill these with verified, public links before submitting:

| Asset | Link / status |
| --- | --- |
| GitHub repository | https://github.com/vishnukusi/leadmind-ai — currently private; make accessible to reviewers or provide an approved public verification copy |
| Live demo | https://leadmind-ai-staging.vercel.app/ — verify availability, login, and backend integration before sharing |
| LinkedIn post | To publish |
| Article | To publish |
| Demo video | To record, upload, and test public access |
| Reddit post | To publish |
| Mandatory individual profile-review form | Each team member must complete it |
| Final team submission form | One submission per team; review all fields together before submitting |

## Social and editorial content

Use a consistent project description across every asset:

> LeadMind AI is a persistent-memory AI sales follow-up agent for real-estate teams. It remembers buyer context across conversations, tracks evolving requirements, prepares grounded property matches and follow-ups, and supports contextual human handoffs.

Suggested article structure:
1. The continuity problem in real-estate sales.
2. Why ordinary chat history is not enough.
3. PostgreSQL vs Hindsight: structured truth and conversational context.
4. The Arjun Rao requirement-change walkthrough.
5. Safety, grounding, approval, and human handoff.
6. Current limitations and next steps.

Suggested video structure:
1. Problem and product introduction.
2. Buyer requirement change.
3. Memory retain and recall evidence.
4. Property match and follow-up.
5. Human handoff.
6. Architecture and honest limitations.

## Claims policy

Only make claims supported by the current demo environment and evidence.

- Do not call the simulated inbox a live WhatsApp integration.
- Do not claim Hindsight or Groq is live unless the current environment confirms connectivity and a real operation.
- Do not describe a staging URL as production.
- Do not claim public repository access while the repository remains private.
- Use only fictional UrbanNest data in screenshots and recordings.
- Distinguish test results recorded earlier from tests rerun for the final submission.

## Final review

Before submitting, verify every public link in a logged-out/incognito browser, confirm that reviewers can access the repository and video, ensure every required team member completed the profile form, and have the whole team approve the single final submission.
