import asyncio
from datetime import datetime, timezone, timedelta
import uuid
from app.db.session import AsyncSessionLocal
from app.models import Appointment, Patient, User, Role
from sqlalchemy import select, delete

async def run_audit():
    async with AsyncSessionLocal() as db:
        # cleanup
        await db.execute(delete(Appointment))
        await db.execute(delete(Patient))
        await db.execute(delete(User))
        
        # setup
        doc = User(id=uuid.uuid4(), email="doc@test.com", passwordHash="xx", role=Role.DOCTOR)
        pat = Patient(id=uuid.uuid4(), fullName="Test Patient", phone="1234567890")
        db.add(doc)
        db.add(pat)
        await db.commit()

        now = datetime.now(timezone.utc)
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = today_start + timedelta(days=1)
        tomorrow_start = today_end
        tomorrow_end = tomorrow_start + timedelta(days=1)
        next_week_start = today_start + timedelta(days=7)
        past_start = today_start - timedelta(days=2)

        def make_apt(start, end):
            apt = Appointment(
                patientId=pat.id,
                doctorId=doc.id,
                treatment="Test",
                startsAt=start,
                endsAt=end,
                updatedAt=now
            )
            db.add(apt)
            return apt

        def current_behavior_query():
            return select(Appointment).order_by(Appointment.startsAt.asc()).limit(20)

        print("--- Scenario A: Appointment Today ---")
        make_apt(now + timedelta(hours=1), now + timedelta(hours=2))
        make_apt(tomorrow_start + timedelta(hours=1), tomorrow_start + timedelta(hours=2))
        await db.commit()
        res = await db.execute(current_behavior_query())
        print(f"Current Behavior matches: {[apt.startsAt.date() for apt in res.scalars().all()]}")
        print("Desired: Should ONLY show Today's appointments.")

        await db.execute(delete(Appointment))
        await db.commit()

        print("--- Scenario B: No appointments today, appointments tomorrow ---")
        make_apt(tomorrow_start + timedelta(hours=1), tomorrow_start + timedelta(hours=2))
        make_apt(next_week_start + timedelta(hours=1), next_week_start + timedelta(hours=2))
        await db.commit()
        res = await db.execute(current_behavior_query())
        print(f"Current Behavior matches: {[apt.startsAt.date() for apt in res.scalars().all()]}")
        print("Desired: Should ONLY show Tomorrow's appointments.")

        await db.execute(delete(Appointment))
        await db.commit()

        print("--- Scenario C: Next appointment several days later ---")
        make_apt(next_week_start + timedelta(hours=1), next_week_start + timedelta(hours=2))
        await db.commit()
        res = await db.execute(current_behavior_query())
        print(f"Current Behavior matches: {[apt.startsAt.date() for apt in res.scalars().all()]}")
        print("Desired: Should ONLY show the future date's appointments.")

        await db.execute(delete(Appointment))
        await db.commit()

        print("--- Scenario D: Only past appointments ---")
        make_apt(past_start + timedelta(hours=1), past_start + timedelta(hours=2))
        await db.commit()
        res = await db.execute(current_behavior_query())
        print(f"Current Behavior matches: {[apt.startsAt.date() for apt in res.scalars().all()]}")
        print("Desired: Empty state (no future).")
        
        await db.execute(delete(Appointment))
        await db.commit()

        print("--- Scenario E: Appointments today and future, manual dates selected ---")
        make_apt(now + timedelta(hours=1), now + timedelta(hours=2))
        make_apt(next_week_start + timedelta(hours=1), next_week_start + timedelta(hours=2))
        await db.commit()
        # Manual query simulates frontend passing startDate/endDate
        res = await db.execute(select(Appointment).where(Appointment.startsAt >= next_week_start, Appointment.startsAt < next_week_start + timedelta(days=1)))
        print(f"Current Behavior (with explicit dates) matches: {[apt.startsAt.date() for apt in res.scalars().all()]}")
        print("Desired: Should ONLY show explicitly filtered dates (Working).")

if __name__ == "__main__":
    asyncio.run(run_audit())
