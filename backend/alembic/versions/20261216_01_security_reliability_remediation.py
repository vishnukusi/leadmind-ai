"""Security & reliability remediation: org WhatsApp configs, outbound outbox, follow-up claims, property defaults, composite tenant FKs.

Revision ID: 20261216_01
Revises: bcb12f9f42dc
Create Date: 2026-12-16
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "20261216_01"
down_revision = "bcb12f9f42dc"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Tenant-scoped unique constraints enabling composite FKs
    op.create_unique_constraint("uq_leads_org_id", "leads", ["organization_id", "id"])
    op.create_unique_constraint("uq_conv_org_id", "conversations", ["organization_id", "id"])
    op.create_unique_constraint("uq_property_org_id", "properties", ["organization_id", "id"])

    # 2. Composite tenant-integrity FKs
    op.create_foreign_key(
        "fk_conv_org_lead",
        "conversations",
        "leads",
        ["organization_id", "lead_id"],
        ["organization_id", "id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_msg_org_conv",
        "messages",
        "conversations",
        ["organization_id", "conversation_id"],
        ["organization_id", "id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_msg_org_lead",
        "messages",
        "leads",
        ["organization_id", "lead_id"],
        ["organization_id", "id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_followup_org_lead",
        "followup_tasks",
        "leads",
        ["organization_id", "lead_id"],
        ["organization_id", "id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_appt_org_lead",
        "appointments",
        "leads",
        ["organization_id", "lead_id"],
        ["organization_id", "id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_handoff_org_lead",
        "handoffs",
        "leads",
        ["organization_id", "lead_id"],
        ["organization_id", "id"],
        ondelete="CASCADE",
    )

    # 3. L-01: Organization-scoped WhatsApp Cloud API phone_number_id mapping
    op.create_table(
        "organization_whatsapp_configs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "organization_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("phone_number_id", sa.String(length=80), nullable=False),
        sa.Column("display_label", sa.String(length=120), nullable=True),
        sa.Column("access_token_env_key", sa.String(length=100), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", name="uq_org_wa_org"),
        sa.UniqueConstraint("phone_number_id", name="uq_org_wa_phone_number_id"),
    )
    op.create_index(
        "ix_organization_whatsapp_configs_organization_id",
        "organization_whatsapp_configs",
        ["organization_id"],
    )
    op.create_index(
        "ix_organization_whatsapp_configs_phone_number_id",
        "organization_whatsapp_configs",
        ["phone_number_id"],
    )

    # 4. L-02: Transactional outbox for reliable outbound message delivery
    op.create_table(
        "outbound_messages",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "organization_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "message_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("messages.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "conversation_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("conversations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "lead_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("leads.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("idempotency_key", sa.String(length=180), nullable=False),
        sa.Column("channel", sa.String(length=40), nullable=False),
        sa.Column("recipient", sa.String(length=64), nullable=False),
        sa.Column("phone_number_id", sa.String(length=80), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="queued"),
        sa.Column("is_opt_out_ack", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("claimed_by", sa.String(length=120), nullable=True),
        sa.Column("provider_message_id", sa.String(length=160), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("message_id", name="uq_outbox_message_id"),
        sa.UniqueConstraint("organization_id", "idempotency_key", name="uq_outbox_org_idem"),
        sa.ForeignKeyConstraint(
            ["organization_id", "conversation_id"],
            ["conversations.organization_id", "conversations.id"],
            ondelete="CASCADE",
            name="fk_outbox_org_conv",
        ),
        sa.ForeignKeyConstraint(
            ["organization_id", "lead_id"],
            ["leads.organization_id", "leads.id"],
            ondelete="CASCADE",
            name="fk_outbox_org_lead",
        ),
    )
    op.create_index("ix_outbound_messages_organization_id", "outbound_messages", ["organization_id"])
    op.create_index("ix_outbound_messages_message_id", "outbound_messages", ["message_id"])
    op.create_index(
        "ix_outbox_status_next_attempt", "outbound_messages", ["status", "next_attempt_at"]
    )
    op.create_index("ix_outbox_org_status", "outbound_messages", ["organization_id", "status"])

    # 5. L-03: Atomic follow-up task claiming columns
    op.add_column("followup_tasks", sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("followup_tasks", sa.Column("claimed_by", sa.String(length=120), nullable=True))
    op.add_column("followup_tasks", sa.Column("claim_token", sa.String(length=64), nullable=True))
    op.create_index(
        "ix_followup_status_sched_claimed",
        "followup_tasks",
        ["status", "scheduled_for", "claimed_at"],
    )

    # 6. L-07: Properties default to non-demo data at schema level
    op.alter_column(
        "properties",
        "is_demo_data",
        existing_type=sa.Boolean(),
        server_default=sa.text("false"),
        existing_nullable=False,
    )


def downgrade() -> None:
    op.alter_column(
        "properties",
        "is_demo_data",
        existing_type=sa.Boolean(),
        server_default=None,
        existing_nullable=False,
    )

    op.drop_index("ix_followup_status_sched_claimed", table_name="followup_tasks")
    op.drop_column("followup_tasks", "claim_token")
    op.drop_column("followup_tasks", "claimed_by")
    op.drop_column("followup_tasks", "claimed_at")

    op.drop_index("ix_outbox_org_status", table_name="outbound_messages")
    op.drop_index("ix_outbox_status_next_attempt", table_name="outbound_messages")
    op.drop_index("ix_outbound_messages_message_id", table_name="outbound_messages")
    op.drop_index("ix_outbound_messages_organization_id", table_name="outbound_messages")
    op.drop_table("outbound_messages")

    op.drop_index(
        "ix_organization_whatsapp_configs_phone_number_id",
        table_name="organization_whatsapp_configs",
    )
    op.drop_index(
        "ix_organization_whatsapp_configs_organization_id",
        table_name="organization_whatsapp_configs",
    )
    op.drop_table("organization_whatsapp_configs")

    op.drop_constraint("fk_handoff_org_lead", "handoffs", type_="foreignkey")
    op.drop_constraint("fk_appt_org_lead", "appointments", type_="foreignkey")
    op.drop_constraint("fk_followup_org_lead", "followup_tasks", type_="foreignkey")
    op.drop_constraint("fk_msg_org_lead", "messages", type_="foreignkey")
    op.drop_constraint("fk_msg_org_conv", "messages", type_="foreignkey")
    op.drop_constraint("fk_conv_org_lead", "conversations", type_="foreignkey")

    op.drop_constraint("uq_property_org_id", "properties", type_="unique")
    op.drop_constraint("uq_conv_org_id", "conversations", type_="unique")
    op.drop_constraint("uq_leads_org_id", "leads", type_="unique")
