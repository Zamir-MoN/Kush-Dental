import pytest

@pytest.mark.asyncio
async def test_health_live(client):
    response = await client.get("/health/live")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert "timestamp" in response.json()

@pytest.mark.asyncio
async def test_health_live_head(client):
    response = await client.head("/health/live")
    assert response.status_code == 200

@pytest.mark.asyncio
async def test_health_ready(client):
    response = await client.get("/health/ready")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready"
    assert "checks" in data
    assert data["checks"]["database"] == "healthy"

@pytest.mark.asyncio
async def test_health_ready_head(client):
    response = await client.head("/health/ready")
    assert response.status_code == 200

