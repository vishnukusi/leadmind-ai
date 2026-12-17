# HackWithHyderabad 4.0 — LeadMind AI Submission Pack

**Team:** Meelos  
**Project:** LeadMind AI  
**Category / theme:** AI agents, persistent memory, and real-world business workflows

> This document is the source of truth for the project's submission narrative. Replace any bracketed placeholders with verified team or publication details before submitting.

## 1. One-line pitch

**LeadMind AI is a persistent-memory AI sales agent for real-estate teams that remembers buyer conversations, tracks changing requirements, and prepares context-aware follow-ups and human handoffs.**

## 2. Short description

Real-estate sales teams manage long-running buyer relationships across calls, messages, and CRM records. Buyer preferences change, commitments get missed, and prospects are often asked to repeat information.

LeadMind AI addresses this continuity problem. It combines a structured PostgreSQL CRM with Hindsight persistent memory and an LLM-powered agent workflow. It recalls relevant buyer context across sessions, tracks requirement changes, grounds property recommendations in a known catalogue, prepares follow-ups, and gives sales representatives contextual handoff briefings.

The UrbanNest Realty workspace and its buyer/property records are fictional demonstration data.

## 3. Problem, user, and outcome

### Who has the problem?

- Real-estate sales representatives managing many active prospects.
- Sales managers who need consistent follow-up and visibility.
- Buyers who expect the sales team to remember their requirements and previous commitments.

### What goes wrong today?

- Buyer context is fragmented across conversations and individual employees.
- A changed budget or preferred location is missed or overwrites earlier context.
- Follow-ups become generic because prior objections and promises are not recalled.
- Human handoffs lack a concise summary of the buyer's journey.

### What LeadMind changes

LeadMind maintains continuity between interactions. It retrieves relevant memory when a buyer returns, uses updated requirements for the next step, and helps a human representative take over with the right context.

## 4. What the product does

1. **Lead and conversation management:** maintains buyer profiles and interaction history.
2. **Persistent memory:** stores and recalls contextual buyer information across sessions using Hindsight.
3. **Requirement evolution:** preserves changes to budget, preferred location, configuration, and timeline.
4. **Grounded property matching:** matches against the configured property catalogue.
5. **Follow-up preparation:** uses buyer context and follow-up rules to prepare next actions.
6. **Human handoff:** generates a briefing with buyer needs, changes, promises, and relevant recalled context.
7. **Management visibility:** provides overview, lead, memory, follow-up, property, handoff, and analytics views.

## 5. Why persistent memory is central

A standard chatbot can respond to the latest message while forgetting the history that gives it meaning. LeadMind uses Hindsight as a contextual memory layer alongside PostgreSQL.

- PostgreSQL remains authoritative for structured CRM records, current requirements, tenant ownership, follow-ups, and audit history.
- Hindsight retains and recalls conversational context, prior preferences, promises, objections, and relevant observations.
- Recalled context does not silently mutate structured CRM facts. Validated application logic records requirement changes in the CRM history.

### Example buyer journey

| Interaction | Buyer context | Agent value |
| --- | --- | --- |
| First conversation | Arjun wants a 3-BHK in Gachibowli, budget ₹85 lakh | Captures the initial requirements |
| Later conversation | Arjun changes his preferred location to Kokapet | Recalls prior context and identifies the changed preference |
| Follow-up | Buyer asks for suitable options | Uses the latest requirement and catalogue-backed matches |
| Human handoff | A representative needs to take over | Provides the conversation context and next action |

This is a demonstration scenario using fictional buyer and property data.

## 6. Technical architecture

~~~text
Next.js dashboard
       │ REST API
       ▼
FastAPI application
       ├── PostgreSQL — transactional CRM source of truth
       ├── Agent orchestrator — validated application tools
       ├── Hindsight — persistent conversational memory
       ├── Groq — LLM reasoning and structured extraction
       ├── Property matching — catalogue-grounded results
       └── Follow-up and handoff services
                    │
                    ▼
              Background worker
~~~

### Stack

- Frontend: Next.js 15, React 19, TypeScript, Tailwind CSS, Recharts
- Backend: Python, FastAPI, Pydantic, SQLAlchemy
- Database: PostgreSQL 16 and Alembic
- Memory: Hindsight Cloud and hindsight-client
- LLM: Groq through a provider abstraction
- Background processing: Python worker
- Testing: Pytest, Ruff, ESLint, TypeScript, Playwright, Docker Compose

See [Architecture](ARCHITECTURE.md) and [Hindsight Memory Design](HINDSIGHT_MEMORY_DESIGN.md) for deeper details.

## 7. Demo walkthrough for judges

Recommended length: 2–3 minutes.

1. **Introduce the problem (15 seconds):** buyer context is lost between conversations, causing repeated questions and weak follow-ups.
2. **Show the product (20 seconds):** sign in and introduce the overview and lead workspace.
3. **Show requirement change (30 seconds):** use the Arjun Rao scenario and change the preferred location from Gachibowli to Kokapet.
4. **Show persistent memory (35 seconds):** open AI Memory and show the relevant retained memory / recall result. Explain the difference between Hindsight context and PostgreSQL structured state.
5. **Show the next action (25 seconds):** demonstrate property matching and follow-up preparation using the updated requirement.
6. **Show human handoff (20 seconds):** open the handoff briefing and explain how a sales representative receives context rather than starting from scratch.
7. **Close (10 seconds):** "LeadMind remembers the relationship, not just the latest message."

Use the detailed [Demo Script](DEMO_SCRIPT.md) and run the [Pre-demo checklist](DEMO_SCRIPT.md#pre-demo-readiness-checklist).

## 8. What is implemented vs. what must be described carefully

| Area | Description for reviewers |
| --- | --- |
| CRM and dashboard | Implemented application functionality; verify against the current demo build |
| Hindsight | Persistent-memory integration is documented and has prior live verification evidence; verify service health during the final demo |
| Groq | LLM provider integration is documented and has prior live verification evidence; verify a live request during the final demo |
| Property matching | Catalogue-grounded matching against fictional sample inventory |
| Follow-ups and handoffs | Application workflow; distinguish preparing/approving actions from any external message delivery |
| Messaging | A simulated inbox is available. Do not claim a live WhatsApp Business account is connected unless Meta credentials and end-to-end delivery are verified |
| Cloud deployment | Staging exists, but verify current API, database, Hindsight, and LLM health before presenting it as fully live |
| Band AI | The repository includes a documented workflow. Claim actual Band AI collaboration only if the workflow was run and evidence captured |

Do not claim that every component is live simply because code or an adapter exists. Use the current health screen and actual demo behavior as evidence.

## 9. Evidence to prepare

Before submission, collect and review:

- A public or reviewer-accessible repository URL.
- A working demo URL or a reproducible local setup.
- Screenshots of Overview, Conversations, AI Memory, Properties, and Handoffs.
- A short screen-recorded demo showing a requirement change and a subsequent memory recall.
- CI status and test output from the final commit.
- Evidence of any required hackathon-specific workflow (including Band AI, if required by the organizers).
- Links to the team's LinkedIn post, article, video, and Reddit post if required by the final form.

Do not include secrets, API keys, real customer information, or private environment files in evidence.

## 10. Final submission checklist

- [ ] Team name is exactly **Meelos**.
- [ ] All team members' full names and contact details are confirmed.
- [ ] Every team member has completed the mandatory profile-review form.
- [ ] Repository access is set to public or otherwise explicitly approved by the organizers.
- [ ] README setup steps have been tested on a clean environment.
- [ ] CI is green for the exact commit being submitted.
- [ ] Live Hindsight and Groq behavior is re-verified, or limitations are disclosed.
- [ ] Demo video is accessible without requesting access.
- [ ] LinkedIn, article, and Reddit URLs are public and correct.
- [ ] One team-approved final submission is submitted.

## 11. Submission copy

### Title

**LeadMind AI — The Real-Estate Sales Agent That Remembers**

### Short pitch

LeadMind AI is a persistent-memory AI sales agent for real-estate teams. It remembers buyer conversations across sessions, tracks changing requirements, grounds property recommendations in a known catalogue, and prepares contextual follow-ups and human handoffs. By combining PostgreSQL's structured CRM with Hindsight's persistent contextual memory, LeadMind helps sales teams continue every buyer relationship without starting from zero.

### Team

**Meelos**

### Repository

https://github.com/vishnukusi/leadmind-ai

### Demo

Use the verified staging URL or a public recording. Do not submit a URL that requires private access or an unconfigured login.

### Team member details

Fill these from the official team registration. Do not infer names or contact information from GitHub usernames.
