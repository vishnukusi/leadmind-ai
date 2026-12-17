# LeadMind AI — Final Demo Readiness Checklist

Use this checklist immediately before a judge-facing demonstration. Do not mark a provider or integration as live unless it has been checked in the current environment.

## 1. Environment and application

- [ ] Confirm the exact frontend and backend URLs being demonstrated.
- [ ] Confirm the frontend points to the intended backend environment.
- [ ] Confirm PostgreSQL is reachable and migrations are current.
- [ ] Confirm the worker is running if demonstrating scheduled follow-ups.
- [ ] Confirm the demo workspace and fictional seed data are present.
- [ ] Confirm login, session restoration, logout, and a protected API request.
- [ ] Confirm the browser is using the intended account and workspace.

## 2. AI and memory integrations

- [ ] Open the application's health/settings view.
- [ ] Confirm Hindsight is enabled and reports connected.
- [ ] Confirm the LLM provider/model is configured and reachable.
- [ ] Run one real retain operation and verify it appears in memory telemetry.
- [ ] Start a separate interaction/session and verify a relevant recall.
- [ ] Verify the recalled fact is relevant to the selected lead.
- [ ] Confirm a provider outage is shown as an outage—not as a fabricated recall.
- [ ] If live integrations cannot be verified, clearly label the run as fallback/offline mode.

## 3. Recommended walkthrough

Use the fictional Arjun Rao journey from the demo script:

1. Open Arjun's lead profile and show his initial requirements.
2. Open his conversation and change the preferred location from Gachibowli to Kokapet.
3. Show the structured requirement history.
4. Open AI Memory and show the corresponding retained/recalled context.
5. Run the memory comparison if the service is available.
6. Match properties and explain any price/budget delta.
7. Prepare a follow-up and show the approval gate.
8. Show the human handoff briefing with current requirements and previous commitments.

Do not spend the demo on features that are not working in the environment being presented.

## 4. Messaging and data honesty

- [ ] Keep the simulated inbox label visible.
- [ ] Do not describe the simulated channel as a live WhatsApp integration.
- [ ] Use only fictional UrbanNest Realty demo records.
- [ ] Do not expose API keys, cookies, tokens, internal logs containing secrets, or personal customer data.
- [ ] Do not claim that a property is actually available outside the configured demo catalogue.

## 5. Recovery plan

- If Groq returns a rate-limit response, wait for the provider's retry window and explain the limitation. Do not silently switch modes while claiming the response came from the live model.
- If Hindsight is unavailable, stop the memory-specific portion or clearly demonstrate a labeled offline/fallback path.
- If the hosted API or frontend is unavailable, use a locally verified environment only if it has already been tested.
- Keep screenshots or a short recording of a successful run as backup evidence, and label recorded material as a recording.

## 6. Final sign-off

Record the date, environment, commit SHA, frontend URL, backend URL, Hindsight status, LLM status, messaging mode, and test result for the actual demo. This makes the evidence reproducible and prevents stale status claims.
