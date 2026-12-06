#!/usr/bin/env python3
"""
Kush Dental Backend CLI — Manage Kush Dental-Issued Image Studio Callback Credentials.

Allows authorized backend operators to issue, list, rotate, and revoke Kush Dental's
own API authentication key (kdi_live_*) and delivery-signing secret (kds_live_*)
directly against Kush Dental's database without passing secrets through a browser.

Usage:
  python scripts/manage_image_studio_credentials.py list
  python scripts/manage_image_studio_credentials.py issue --label "Studio Production"
  python scripts/manage_image_studio_credentials.py rotate <credential_uuid> --reason "Scheduled rotation"
  python scripts/manage_image_studio_credentials.py revoke <credential_uuid> --reason "Compromised"
"""
import argparse
import asyncio
import json
import sys
import uuid
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.db.session import AsyncSessionLocal
from app.services.image_studio_service import (
    issue_callback_credential,
    list_callback_credentials,
    revoke_callback_credential,
    rotate_callback_credential,
)


async def _run(args: argparse.Namespace) -> int:
    async with AsyncSessionLocal() as db:
        if args.command == "list":
            res = await list_callback_credentials(db)
            print(json.dumps(res.model_dump(mode="json"), indent=2))
            return 0
        if args.command == "issue":
            res = await issue_callback_credential(db, label=args.label)
            print(json.dumps(res.model_dump(mode="json"), indent=2))
            print(
                "\n[NOTICE] Save apiKey and deliverySigningSecret into Image Generator Studio's "
                "Integration Settings now. They cannot be retrieved again.",
                file=sys.stderr,
            )
            return 0
        if args.command == "rotate":
            res = await rotate_callback_credential(
                db,
                credential_id=uuid.UUID(args.credential_id),
                label=args.label,
                reason=args.reason,
            )
            print(json.dumps(res.model_dump(mode="json"), indent=2))
            print(
                "\n[NOTICE] Save the new apiKey and deliverySigningSecret into Image Generator Studio's "
                "Integration Settings now. The previous credential is revoked.",
                file=sys.stderr,
            )
            return 0
        if args.command == "revoke":
            res = await revoke_callback_credential(
                db,
                credential_id=uuid.UUID(args.credential_id),
                reason=args.reason,
            )
            print(json.dumps(res.model_dump(mode="json"), indent=2))
            return 0
    return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Manage Kush Dental-issued Image Studio callback credentials")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("list", help="List non-secret metadata for issued callback credentials")

    p_issue = sub.add_parser("issue", help="Issue a new Kush Dental callback API key and delivery-signing secret")
    p_issue.add_argument("--label", default="Image Generator Studio", help="Human-readable credential label")

    p_rotate = sub.add_parser("rotate", help="Atomically revoke an active credential and issue a replacement")
    p_rotate.add_argument("credential_id", help="UUID of the active credential to rotate")
    p_rotate.add_argument("--label", default=None, help="Optional new label")
    p_rotate.add_argument("--reason", default="CLI rotation", help="Audit reason")

    p_revoke = sub.add_parser("revoke", help="Immediately revoke an active callback credential")
    p_revoke.add_argument("credential_id", help="UUID of the credential to revoke")
    p_revoke.add_argument("--reason", default="CLI revocation", help="Audit reason")

    args = parser.parse_args()
    return asyncio.run(_run(args))


if __name__ == "__main__":
    raise SystemExit(main())
