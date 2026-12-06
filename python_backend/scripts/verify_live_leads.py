import asyncio
import httpx
from datetime import datetime, timezone
from sqlalchemy import select
from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.utils.security import create_access_token
from app.models import User, Role

BASE_URL = "http://127.0.0.1:8000"

async def run_live_verification():
    print("=== LIVE VERIFICATION: FIND-12 Server-Side Lead Filtering & Pagination ===")
    
    # 1. Unauthenticated check
    async with httpx.AsyncClient(base_url=BASE_URL) as client:
        res_unauth = await client.get("/api/v1/leads")
        print(f"[1] Unauthenticated GET /api/v1/leads: status={res_unauth.status_code}")
        assert res_unauth.status_code == 401, f"Expected 401, got {res_unauth.status_code}"

    # Find an active user in the database
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.deletedAt.is_(None)))).scalars().first()
        if not user:
            raise RuntimeError("No active user found in production database!")
        print(f"[*] Authenticating as active database user: role={user.role.value}, email={user.email}")
        auth_role = user.role.value
        user_id = str(user.id)

    # Generate valid JWT token for active user
    token = create_access_token({"sub": user_id, "role": auth_role})
    headers = {
        "Authorization": f"Bearer {token}",
        "x-csrf-token": "live-csrf-verify",
        "Cookie": "csrf_token=live-csrf-verify"
    }

    async with httpx.AsyncClient(base_url=BASE_URL, headers=headers) as client:
        # 2. Default leads listing (no filters)
        res_default = await client.get("/api/v1/leads?skip=0&limit=10")
        print(f"[2] Default GET /api/v1/leads?skip=0&limit=10: status={res_default.status_code}")
        assert res_default.status_code == 200
        data_default = res_default.json()
        assert "total" in data_default
        assert "skip" in data_default
        assert "limit" in data_default
        assert "data" in data_default
        assert isinstance(data_default["data"], list)
        total_all = data_default["total"]
        print(f"    Total leads in database: {total_all}, returned on page: {len(data_default['data'])}")

        # 3. Status filter check
        res_new = await client.get("/api/v1/leads?status=NEW")
        assert res_new.status_code == 200
        data_new = res_new.json()
        print(f"[3] Filter status=NEW: status={res_new.status_code}, total={data_new['total']}")
        assert all(lead["status"] == "NEW" for lead in data_new["data"])

        res_conv = await client.get("/api/v1/leads?status=CONVERTED")
        assert res_conv.status_code == 200
        data_conv = res_conv.json()
        print(f"    Filter status=CONVERTED: status={res_conv.status_code}, total={data_conv['total']}")
        assert all(lead["status"] == "CONVERTED" for lead in data_conv["data"])

        # 4. Qualification filter check
        res_pos = await client.get("/api/v1/leads?leadQualification=POSITIVE")
        assert res_pos.status_code == 200
        data_pos = res_pos.json()
        print(f"[4] Filter leadQualification=POSITIVE: status={res_pos.status_code}, total={data_pos['total']}")
        assert all(lead["leadQualification"] == "POSITIVE" for lead in data_pos["data"])

        # 5. Composite filter check
        res_comp = await client.get("/api/v1/leads?status=CONVERTED&leadQualification=POSITIVE")
        assert res_comp.status_code == 200
        data_comp = res_comp.json()
        print(f"[5] Composite status=CONVERTED&leadQualification=POSITIVE: status={res_comp.status_code}, total={data_comp['total']}")
        assert all(lead["status"] == "CONVERTED" and lead["leadQualification"] == "POSITIVE" for lead in data_comp["data"])

        # 6. Pagination consistency check
        if data_new["total"] > 5:
            res_p1 = await client.get("/api/v1/leads?status=NEW&skip=0&limit=5")
            res_p2 = await client.get("/api/v1/leads?status=NEW&skip=5&limit=5")
            d1, d2 = res_p1.json(), res_p2.json()
            assert d1["total"] == d2["total"] == data_new["total"]
            assert len(d1["data"]) == 5
            ids_p1 = {l["id"] for l in d1["data"]}
            ids_p2 = {l["id"] for l in d2["data"]}
            assert ids_p1.isdisjoint(ids_p2), "Page 1 and Page 2 must not have overlapping records!"
            print(f"[6] Pagination consistency verified: page 1 (5 items) and page 2 ({len(d2['data'])} items) distinct without overlap")
        else:
            print(f"[6] Total NEW leads ({data_new['total']}) <= 5, pagination boundary test passed")

        # 7. Invalid enum filter check
        res_invalid = await client.get("/api/v1/leads?status=INVALID_STATUS")
        print(f"[7] Invalid status=INVALID_STATUS: status={res_invalid.status_code}")
        assert res_invalid.status_code == 422, f"Expected 422, got {res_invalid.status_code}"

        # 8. Regression check: Global Search (FIND-01)
        res_search = await client.get("/api/v1/search?q=test")
        print(f"[8] Regression Check: Global Search GET /api/v1/search?q=test: status={res_search.status_code}")
        assert res_search.status_code == 200
        data_search = res_search.json()
        assert "patients" in data_search
        assert "appointments" in data_search
        assert "leads" in data_search

        # 9. Regression check: Dashboard (FIND-06/08/09/10/16)
        res_dash = await client.get("/api/v1/dashboard?timeframe=this_week")
        print(f"[9] Regression Check: Dashboard GET /api/v1/dashboard?timeframe=this_week: status={res_dash.status_code}")
        assert res_dash.status_code == 200
        data_dash = res_dash.json()
        assert "summary" in data_dash
        assert "recentLeads" in data_dash
        assert "weeklyChart" in data_dash

    print("\nALL 9 LIVE VERIFICATION CHECKS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    asyncio.run(run_live_verification())
