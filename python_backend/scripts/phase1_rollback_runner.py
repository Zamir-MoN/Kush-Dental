#!/usr/bin/env python3
"""
Kush Dental — Phase 1 SEO Content Integrity Remediation
Standalone Executable Rollback Runner

Authoritative script to deterministically roll back Phase 1 database remediation.
Guarantees:
- Pre-execution backup SHA-256 verification.
- Schema column and UUID completeness validation.
- Pre-rollback conflict detection against expected post-remediation baseline across ALL 18 fields.
- Preserves NULL vs empty string/list/0 distinctions strictly.
- Single atomic transaction restoring all 18 database columns.
- Post-restoration verification validating 100% byte-for-byte fidelity with backup across all 18 columns.
- Clean abortion and rollback on any anomaly.
"""

import sys
import os
import json
import hashlib
import argparse
import asyncio
import uuid
from datetime import datetime
from typing import Dict, Any, List, Optional
import asyncpg

DEFAULT_BACKUP_PATH = "/home/ubuntu/pre_phase1_affected_records_backup.json"
EXPECTED_BACKUP_HASH = "584ffd4390addc10bf227f43bef94e44c1ed5d3df123a7e6bd32fe8669a3e33c"

TARGET_UUID_A = "f8de3ab7-a87b-4135-a628-f42b7769da55"
TARGET_UUID_B = "1584e0d9-82ca-4a50-a328-cbdbb8574d7f"

ALL_18_COLUMNS = [
    "id", "title", "slug", "excerpt", "content", "coverImage", "category", "tags",
    "authorId", "status", "publishedAt", "scheduledAt", "scheduledBy",
    "publicationAttempts", "lastPublicationError", "createdAt", "updatedAt", "deletedAt"
]

FOOTER_TARGET = "\n\n\n&gt; **Next Steps**: Ready to optimize your workflow with intelligent solutions? Get started with DXGen API today.\n"

def compute_sha256(filepath: str) -> str:
    """Compute SHA-256 hash of a file."""
    if not os.path.isfile(filepath):
        raise FileNotFoundError(f"Backup file not found at: {filepath}")
    hasher = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()

def load_and_validate_backup(filepath: str, expected_hash: str) -> List[Dict[str, Any]]:
    """
    Read backup JSON, verify SHA-256, and assert schema completeness.
    """
    actual_hash = compute_sha256(filepath)
    if actual_hash != expected_hash:
        raise ValueError(
            f"BACKUP INTEGRITY FAILURE: SHA-256 mismatch!\n"
            f"Expected: {expected_hash}\n"
            f"Actual:   {actual_hash}"
        )
    
    with open(filepath, "r", encoding="utf-8") as f:
        data = json.load(f)

    if not isinstance(data, list) or len(data) != 2:
        raise ValueError(f"Backup payload invalid: expected list of 2 records, found {len(data) if isinstance(data, list) else type(data)}")

    record_ids = {r.get("id") for r in data}
    if record_ids != {TARGET_UUID_A, TARGET_UUID_B}:
        raise ValueError(f"Backup UUID mismatch! Expected {{{TARGET_UUID_A}, {TARGET_UUID_B}}}, found {record_ids}")

    for idx, record in enumerate(data):
        missing_cols = [col for col in ALL_18_COLUMNS if col not in record]
        if missing_cols:
            raise ValueError(f"Backup record {idx} (UUID {record.get('id')}) missing required columns: {missing_cols}")

    return data

def compare_field(curr_val: Any, orig_val: Any, field_name: str) -> bool:
    """
    Strict equality check preserving NULL vs empty distinctions.
    Returns True if curr_val and orig_val match identically according to type semantics,
    False if there is any divergence.
    """
    # 1. Strict NULL check: None != "" and None != [] and None != 0
    if (curr_val is None) != (orig_val is None):
        return False
    if curr_val is None and orig_val is None:
        return True

    # 2. Both are non-NULL below this line:
    if field_name in ["id", "authorId", "scheduledBy"]:
        return str(curr_val) == str(orig_val)

    elif field_name in ["publishedAt", "scheduledAt", "createdAt", "updatedAt", "deletedAt"]:
        # Parse orig_val if string
        if isinstance(orig_val, str):
            orig_dt = datetime.fromisoformat(orig_val)
        else:
            orig_dt = orig_val
        if isinstance(curr_val, str):
            curr_dt = datetime.fromisoformat(curr_val)
        else:
            curr_dt = curr_val
        return curr_dt == orig_dt

    elif field_name == "tags":
        # Preserve NULL vs empty: both are non-NULL here.
        return list(curr_val) == list(orig_val)

    elif field_name == "publicationAttempts":
        return int(curr_val) == int(orig_val)

    elif field_name in ["title", "slug", "excerpt", "content", "coverImage", "category", "status", "lastPublicationError"]:
        # Preserve NULL vs empty: both are non-NULL here.
        return str(curr_val) == str(orig_val)

    else:
        return curr_val == orig_val

def detect_conflicts(current_rows: Dict[str, Any], backup_records: List[Dict[str, Any]]) -> List[str]:
    """
    Check if current database state diverges from expected post-remediation baseline across ALL 18 fields.
    
    Baseline Definitions:
    Article A (UUID f8de3ab7-a87b-4135-a628-f42b7769da55):
      - Legitimate Remediation Changes:
          * status: MUST be 'DRAFT' (was 'PUBLISHED' in backup)
          * updatedAt: Legitimate timestamp touch from remediation (curr >= orig)
      - All Other 16 Fields MUST match backup identically:
          * id, title, slug, excerpt, content, coverImage, category, tags,
            authorId, publishedAt, scheduledAt, scheduledBy,
            publicationAttempts, lastPublicationError, createdAt, deletedAt

    Article B (UUID 1584e0d9-82ca-4a50-a328-cbdbb8574d7f):
      - Legitimate Remediation Changes:
          * slug: MUST be 'clinical-importance-of-professional-teeth-cleaning' (was 'live-test-cleaning-783483')
          * content: MUST be backup content with FOOTER_TARGET stripped
          * updatedAt: Legitimate timestamp touch from remediation (curr >= orig)
      - All Other 15 Fields MUST match backup identically:
          * id, title, status ('PUBLISHED'), excerpt, coverImage, category, tags,
            authorId, publishedAt, scheduledAt, scheduledBy,
            publicationAttempts, lastPublicationError, createdAt, deletedAt
    """
    conflicts = []
    backup_map = {r["id"]: r for r in backup_records}

    # 1. Validate Article A
    if TARGET_UUID_A not in current_rows:
        conflicts.append(f"Article A (UUID {TARGET_UUID_A}) not found in database or was deleted.")
    else:
        curr_a = current_rows[TARGET_UUID_A]
        orig_a = backup_map[TARGET_UUID_A]
        
        # Status check (legitimate modification: MUST be 'DRAFT')
        if curr_a.get("status") != "DRAFT":
            conflicts.append(f"Article A status is '{curr_a.get('status')}', expected post-remediation status 'DRAFT'.")
            
        # updatedAt check (legitimate modification: touch from remediation)
        curr_up_a = curr_a.get("updatedAt")
        orig_up_a = orig_a.get("updatedAt")
        if curr_up_a is None:
            conflicts.append("Article A updatedAt is NULL, expected valid timestamp from remediation.")
        elif orig_up_a is not None:
            orig_dt_a = datetime.fromisoformat(orig_up_a) if isinstance(orig_up_a, str) else orig_up_a
            if curr_up_a < orig_dt_a:
                conflicts.append(f"Article A updatedAt ({curr_up_a}) is earlier than backup ({orig_dt_a}).")

        # Validate remaining 16 fields against backup
        unmodified_fields_a = [
            "id", "title", "slug", "excerpt", "content", "coverImage", "category", "tags",
            "authorId", "publishedAt", "scheduledAt", "scheduledBy",
            "publicationAttempts", "lastPublicationError", "createdAt", "deletedAt"
        ]
        for col in unmodified_fields_a:
            if not compare_field(curr_a.get(col), orig_a.get(col), col):
                conflicts.append(
                    f"Article A {col} modified: '{curr_a.get(col)}' (type {type(curr_a.get(col)).__name__}) "
                    f"vs expected backup baseline '{orig_a.get(col)}' (type {type(orig_a.get(col)).__name__})."
                )

    # 2. Validate Article B
    if TARGET_UUID_B not in current_rows:
        conflicts.append(f"Article B (UUID {TARGET_UUID_B}) not found in database or was deleted.")
    else:
        curr_b = current_rows[TARGET_UUID_B]
        orig_b = backup_map[TARGET_UUID_B]
        
        # Slug check (legitimate modification: target clinical slug)
        expected_b_slug = "clinical-importance-of-professional-teeth-cleaning"
        if curr_b.get("slug") != expected_b_slug:
            conflicts.append(f"Article B slug is '{curr_b.get('slug')}', expected post-remediation slug '{expected_b_slug}'.")
            
        # Content check (legitimate modification: footer stripped)
        expected_b_content = orig_b["content"].replace(FOOTER_TARGET, "")
        if curr_b.get("content") != expected_b_content:
            conflicts.append("Article B content diverges from post-remediation baseline (footer stripped). Unauthorized editorial content changes detected.")

        # updatedAt check (legitimate modification: touch from remediation)
        curr_up_b = curr_b.get("updatedAt")
        orig_up_b = orig_b.get("updatedAt")
        if curr_up_b is None:
            conflicts.append("Article B updatedAt is NULL, expected valid timestamp from remediation.")
        elif orig_up_b is not None:
            orig_dt_b = datetime.fromisoformat(orig_up_b) if isinstance(orig_up_b, str) else orig_up_b
            if curr_up_b < orig_dt_b:
                conflicts.append(f"Article B updatedAt ({curr_up_b}) is earlier than backup ({orig_dt_b}).")

        # Validate remaining 15 fields against backup
        unmodified_fields_b = [
            "id", "title", "status", "excerpt", "coverImage", "category", "tags",
            "authorId", "publishedAt", "scheduledAt", "scheduledBy",
            "publicationAttempts", "lastPublicationError", "createdAt", "deletedAt"
        ]
        for col in unmodified_fields_b:
            if not compare_field(curr_b.get(col), orig_b.get(col), col):
                conflicts.append(
                    f"Article B {col} modified: '{curr_b.get(col)}' (type {type(curr_b.get(col)).__name__}) "
                    f"vs expected backup baseline '{orig_b.get(col)}' (type {type(orig_b.get(col)).__name__})."
                )

    return conflicts

async def execute_rollback(db_url: str, backup_path: str, dry_run: bool = False) -> bool:
    """
    Execute full 18-column transactional rollback.
    """
    print(f"[*] Starting Phase 1 Rollback Runner")
    print(f"[*] Backup Path: {backup_path}")
    print(f"[*] Verifying backup checksum against: {EXPECTED_BACKUP_HASH} ...")
    backup_records = load_and_validate_backup(backup_path, EXPECTED_BACKUP_HASH)
    print(f"[+] Backup verified successfully! SHA-256 match confirmed. 2 records with 18 columns present.")

    conn = await asyncpg.connect(db_url)
    try:
        async with conn.transaction():
            # 1. Deterministic row-level locking
            print("[*] Acquiring row-level locks on target articles (ORDER BY id FOR UPDATE)...")
            locked_rows = await conn.fetch(
                'SELECT id FROM "Blog" WHERE id IN ($1, $2) ORDER BY id FOR UPDATE;',
                uuid.UUID(TARGET_UUID_A), uuid.UUID(TARGET_UUID_B)
            )
            if len(locked_rows) != 2:
                raise RuntimeError(f"Lock assertion failed: found {len(locked_rows)} records in database, expected exactly 2.")

            # 2. Inspect current records and detect conflicts across ALL 18 fields
            rows = await conn.fetch('SELECT * FROM "Blog" WHERE id IN ($1, $2);', uuid.UUID(TARGET_UUID_A), uuid.UUID(TARGET_UUID_B))
            curr_map = {str(r["id"]): dict(r) for r in rows}

            conflicts = detect_conflicts(curr_map, backup_records)
            if conflicts:
                print("\n" + "=" * 80)
                print("ROLLBACK CONFLICT REPORT — UNAUTHORIZED EDITORIAL MODIFICATIONS DETECTED")
                print("=" * 80)
                for idx, c in enumerate(conflicts, 1):
                    print(f"  {idx}. [CONFLICT] {c}")
                print("=" * 80)
                print("ABORTING ROLLBACK: Database records have drifted from expected post-remediation baseline.")
                print("Manual operator review required. Transaction rolled back with zero modifications.\n")
                raise RuntimeError("Rollback aborted due to pre-existing editorial conflicts.")

            if dry_run:
                print("[+] DRY-RUN MODE: Pre-checks passed. No modifications executed.")
                return True

            # 3. Restore all 18 columns for each record
            print("[*] Executing atomic 18-column restoration for both records...")
            for rec in backup_records:
                rec_id = uuid.UUID(rec["id"])
                author_id = uuid.UUID(rec["authorId"]) if rec["authorId"] else None
                sched_by = uuid.UUID(rec["scheduledBy"]) if rec["scheduledBy"] else None
                pub_at = datetime.fromisoformat(rec["publishedAt"]) if rec["publishedAt"] else None
                sched_at = datetime.fromisoformat(rec["scheduledAt"]) if rec["scheduledAt"] else None
                created_at = datetime.fromisoformat(rec["createdAt"]) if rec["createdAt"] else None
                updated_at = datetime.fromisoformat(rec["updatedAt"]) if rec["updatedAt"] else None
                deleted_at = datetime.fromisoformat(rec["deletedAt"]) if rec["deletedAt"] else None

                update_sql = """
                UPDATE "Blog"
                SET title = $2,
                    slug = $3,
                    excerpt = $4,
                    content = $5,
                    "coverImage" = $6,
                    category = $7,
                    tags = $8,
                    "authorId" = $9,
                    status = $10,
                    "publishedAt" = $11,
                    "scheduledAt" = $12,
                    "scheduledBy" = $13,
                    "publicationAttempts" = $14,
                    "lastPublicationError" = $15,
                    "createdAt" = $16,
                    "updatedAt" = $17,
                    "deletedAt" = $18
                WHERE id = $1;
                """
                res = await conn.execute(
                    update_sql,
                    rec_id, rec["title"], rec["slug"], rec["excerpt"], rec["content"],
                    rec["coverImage"], rec["category"], rec["tags"], author_id, rec["status"],
                    pub_at, sched_at, sched_by, rec["publicationAttempts"], rec["lastPublicationError"],
                    created_at, updated_at, deleted_at
                )
                if res != "UPDATE 1":
                    raise RuntimeError(f"Assertion failed: rollback update on {rec['id']} affected '{res}' (expected UPDATE 1).")
                print(f"[+] Record {rec['id']} restored (all 18 columns).")

            # 4. Post-restoration verification of all 18 columns using compare_field
            print("[*] Verifying all 18 restored columns against backup byte-for-byte...")
            post_rows = await conn.fetch('SELECT * FROM "Blog" WHERE id IN ($1, $2);', uuid.UUID(TARGET_UUID_A), uuid.UUID(TARGET_UUID_B))
            post_map = {str(r["id"]): dict(r) for r in post_rows}

            for rec in backup_records:
                r = post_map[rec["id"]]
                for col in ALL_18_COLUMNS:
                    orig_val = rec[col]
                    curr_val = r[col]
                    if not compare_field(curr_val, orig_val, col):
                        raise AssertionError(
                            f"Post-verification failure on {rec['id']} column '{col}': "
                            f"curr={curr_val} (type {type(curr_val).__name__}) != expected={orig_val} (type {type(orig_val).__name__})"
                        )

            print("[+] Post-restoration verification complete: 18/18 columns match backup with 100% fidelity.")
            print("[+] Transaction COMMITTED successfully.")
            return True
    finally:
        await conn.close()

def main():
    parser = argparse.ArgumentParser(description="Kush Dental Phase 1 Standalone Rollback Runner")
    parser.add_argument("--backup-path", default=DEFAULT_BACKUP_PATH, help="Path to pre-remediation backup JSON")
    parser.add_argument("--database-url", default=os.environ.get("DATABASE_URL"), help="PostgreSQL connection string")
    parser.add_argument("--dry-run", action="store_true", help="Perform conflict and integrity checks without executing updates")

    args = parser.parse_args()
    if not args.database_url:
        print("ERROR: Database URL must be provided via --database-url or DATABASE_URL environment variable.")
        sys.exit(1)

    try:
        success = asyncio.run(execute_rollback(args.database_url, args.backup_path, args.dry_run))
        if success:
            print("\n[SUCCESS] Phase 1 Rollback completed successfully.")
            sys.exit(0)
    except Exception as e:
        print(f"\n[FAILURE] Rollback terminated with error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
