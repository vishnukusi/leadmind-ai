from fastapi import APIRouter

from app.api.v1.endpoints import (
    analytics,
    auth,
    conversations,
    followups,
    handoffs,
    leads,
    memory,
    properties,
    settings,
    webhooks,
)

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(leads.router)
api_v1_router.include_router(conversations.router)
api_v1_router.include_router(memory.router)
api_v1_router.include_router(followups.router)
api_v1_router.include_router(properties.router)
api_v1_router.include_router(handoffs.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(settings.router)
api_v1_router.include_router(webhooks.router)
