import pytest
from pydantic import ValidationError
from app.schemas.lead import PublicLeadCreate, PublicUrgentVisitCreate

# ============================================================================
# PublicLeadCreate Schema Tests
# ============================================================================

def test_public_lead_missing_privacy_consent_rejected():
    """1. Missing privacy acknowledgement must be rejected."""
    with pytest.raises(ValidationError) as exc_info:
        PublicLeadCreate(
            name="John Doe",
            phone="9876543210",
            desiredTreatment="Cleaning"
        )
    errors = exc_info.value.errors()
    assert any(e["type"] == "missing" and "privacy" in str(e["loc"]) for e in errors)

def test_public_lead_null_privacy_consent_rejected():
    """2. privacyConsent: null/None must be rejected."""
    with pytest.raises(ValidationError) as exc_info:
        PublicLeadCreate(
            name="John Doe",
            phone="9876543210",
            desiredTreatment="Cleaning",
            privacyConsent=None
        )
    assert "Privacy policy acknowledgement is required to submit" in str(exc_info.value)

def test_public_lead_false_privacy_consent_rejected():
    """3. privacyConsent: false must be rejected."""
    with pytest.raises(ValidationError) as exc_info:
        PublicLeadCreate(
            name="John Doe",
            phone="9876543210",
            desiredTreatment="Cleaning",
            privacyConsent=False
        )
    assert "Privacy policy acknowledgement is required to submit" in str(exc_info.value)

def test_public_lead_true_privacy_consent_camelcase_accepted():
    """4. privacyConsent: true (camelCase) is accepted."""
    lead = PublicLeadCreate(
        name="John Doe",
        phone="9876543210",
        desiredTreatment="Cleaning",
        privacyConsent=True
    )
    assert lead.privacyConsent is True
    assert lead.marketingConsent is False  # Defaults to False

def test_public_lead_true_privacy_consent_snake_case_accepted():
    """5. privacy_consent: true (snake_case alias) is accepted."""
    lead = PublicLeadCreate(
        name="John Doe",
        phone="9876543210",
        desiredTreatment="Cleaning",
        privacy_consent=True,
        marketing_consent=True
    )
    assert lead.privacyConsent is True
    assert lead.marketingConsent is True

def test_public_lead_marketing_consent_optional():
    """6. Optional marketing consent remains optional and independent."""
    # Omitted
    lead1 = PublicLeadCreate(name="John Doe", phone="9876543210", privacyConsent=True)
    assert lead1.marketingConsent is False

    # Explicit False
    lead2 = PublicLeadCreate(name="John Doe", phone="9876543210", privacyConsent=True, marketingConsent=False)
    assert lead2.marketingConsent is False

    # Explicit True
    lead3 = PublicLeadCreate(name="John Doe", phone="9876543210", privacyConsent=True, marketingConsent=True)
    assert lead3.marketingConsent is True


# ============================================================================
# PublicUrgentVisitCreate Schema Tests
# ============================================================================

def test_public_urgent_visit_missing_privacy_consent_rejected():
    """7. Urgent visit missing privacy acknowledgement must be rejected."""
    with pytest.raises(ValidationError) as exc_info:
        PublicUrgentVisitCreate(
            name="Jane Doe",
            phone="9876543210",
            email="jane@example.com",
            problemDescription="Toothache started yesterday"
        )
    errors = exc_info.value.errors()
    assert any(e["type"] == "missing" and "privacy" in str(e["loc"]) for e in errors)

def test_public_urgent_visit_null_privacy_consent_rejected():
    """8. Urgent visit privacyConsent: null/None must be rejected."""
    with pytest.raises(ValidationError) as exc_info:
        PublicUrgentVisitCreate(
            name="Jane Doe",
            phone="9876543210",
            email="jane@example.com",
            problemDescription="Toothache started yesterday",
            privacyConsent=None
        )
    assert "Privacy policy acknowledgement is required to submit" in str(exc_info.value)

def test_public_urgent_visit_false_privacy_consent_rejected():
    """9. Urgent visit privacyConsent: false must be rejected."""
    with pytest.raises(ValidationError) as exc_info:
        PublicUrgentVisitCreate(
            name="Jane Doe",
            phone="9876543210",
            email="jane@example.com",
            problemDescription="Toothache started yesterday",
            privacyConsent=False
        )
    assert "Privacy policy acknowledgement is required to submit" in str(exc_info.value)

def test_public_urgent_visit_true_privacy_consent_camelcase_accepted():
    """10. Urgent visit privacyConsent: true (camelCase) is accepted."""
    urgent = PublicUrgentVisitCreate(
        name="Jane Doe",
        phone="9876543210",
        email="jane@example.com",
        problemDescription="Toothache started yesterday",
        privacyConsent=True
    )
    assert urgent.privacyConsent is True
    assert urgent.marketingConsent is False

def test_public_urgent_visit_true_privacy_consent_snake_case_accepted():
    """11. Urgent visit privacy_consent: true (snake_case alias) is accepted."""
    urgent = PublicUrgentVisitCreate(
        name="Jane Doe",
        phone="9876543210",
        email="jane@example.com",
        problemDescription="Toothache started yesterday",
        privacy_consent=True,
        marketing_consent=True
    )
    assert urgent.privacyConsent is True
    assert urgent.marketingConsent is True

def test_public_urgent_visit_marketing_consent_optional():
    """12. Urgent visit marketing consent remains optional and independent."""
    u1 = PublicUrgentVisitCreate(
        name="Jane", phone="9876543210", email="j@e.com", problemDescription="Pain pain", privacyConsent=True
    )
    assert u1.marketingConsent is False

    u2 = PublicUrgentVisitCreate(
        name="Jane", phone="9876543210", email="j@e.com", problemDescription="Pain pain", privacyConsent=True, marketingConsent=True
    )
    assert u2.marketingConsent is True


# ============================================================================
# Model Validation from Raw Request Dicts (HTTP payload simulation)
# ============================================================================

def test_model_validate_raw_dict_payloads():
    """13. Validate raw dict deserialization matching HTTP JSON requests."""
    # Missing -> rejected
    with pytest.raises(ValidationError):
        PublicLeadCreate.model_validate({"name": "Test", "phone": "+1234567890"})

    # Null -> rejected
    with pytest.raises(ValidationError):
        PublicLeadCreate.model_validate({"name": "Test", "phone": "+1234567890", "privacyConsent": None})

    # False -> rejected
    with pytest.raises(ValidationError):
        PublicLeadCreate.model_validate({"name": "Test", "phone": "+1234567890", "privacyConsent": False})

    # Snake-case false -> rejected
    with pytest.raises(ValidationError):
        PublicLeadCreate.model_validate({"name": "Test", "phone": "+1234567890", "privacy_consent": False})

    # True camelCase -> accepted
    res_camel = PublicLeadCreate.model_validate({"name": "Test", "phone": "+1234567890", "privacyConsent": True})
    assert res_camel.privacyConsent is True

    # True snake_case -> accepted
    res_snake = PublicLeadCreate.model_validate({"name": "Test", "phone": "+1234567890", "privacy_consent": True})
    assert res_snake.privacyConsent is True
