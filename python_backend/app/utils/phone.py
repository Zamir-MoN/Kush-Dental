import re
from typing import List

def canonicalize_phone(phone: str) -> str:
    """
    Normalizes and canonicalizes a phone number to a consistent canonical representation:
    - Strips whitespace, hyphens, parens, dots, and formatting characters.
    - Indian numbers:
      - 10 digits (e.g., 9876543210): canonicalized to +919876543210.
      - 11 digits starting with 0 (e.g., 09876543210): leading 0 stripped -> +919876543210.
      - 12 digits starting with 91 (e.g., 919876543210): canonicalized to +919876543210.
      - +91 followed by 10 digits (e.g., +919876543210): canonicalized to +919876543210.
    - International numbers with leading '+':
      - Preserves country code and digits (e.g. +14155552671).
    - Other non-empty digit strings:
      - Preserves digits without data loss.
    """
    if not phone:
        return ""
    
    raw = phone.strip()
    has_plus = raw.startswith('+')
    digits = re.sub(r'\D', '', raw)
    
    if not digits:
        return ""
    
    # 1. Standard Indian 10-digit number (with or without leading +, e.g. 9876543210 or +9876543210)
    if len(digits) == 10:
        return f"+91{digits}"
    
    # 2. Indian number with leading 0 trunk prefix (e.g., 09876543210 or +09876543210)
    if len(digits) == 11 and digits.startswith('0'):
        return f"+91{digits[1:]}"
    
    # 3. Indian number with 91 country code (e.g., 919876543210 or +919876543210)
    if len(digits) == 12 and digits.startswith('91'):
        return f"+{digits}"
        
    # 4. Indian number with 91 followed by trunk 0 (e.g., +91 09876543210)
    if len(digits) == 13 and digits.startswith('910'):
        return f"+91{digits[3:]}"
        
    # 5. International numbers with '+'
    if has_plus:
        return f"+{digits}"
        
    return digits

def normalize_phone(phone: str) -> str:
    """
    Standard normalization endpoint helper.
    Delegates to canonicalize_phone for consistent canonical representation.
    """
    return canonicalize_phone(phone)

def get_phone_lookup_variants(phone: str) -> List[str]:
    """
    Generates all equivalent representations of a phone number so that historical
    records stored in different formats (e.g. '09876543210', '9876543210', '+919876543210', '+9310889252')
    can be reliably matched during duplicate detection.
    """
    if not phone:
        return []
        
    canonical = canonicalize_phone(phone)
    raw_digits = re.sub(r'\D', '', phone)
    
    variants = set()
    if canonical:
        variants.add(canonical)
    if raw_digits:
        variants.add(raw_digits)
    if phone.strip():
        variants.add(phone.strip())
        
    # If this is an Indian number in canonical format (+91XXXXXXXXXX):
    if canonical.startswith("+91") and len(canonical) == 13:
        core_10 = canonical[3:]
        variants.add(core_10)             # 9876543210
        variants.add(f"0{core_10}")       # 09876543210
        variants.add(f"91{core_10}")      # 919876543210
        variants.add(f"+91{core_10}")     # +919876543210
        variants.add(f"+{core_10}")       # +9876543210 (historical anomaly)
    elif len(raw_digits) == 10:
        variants.add(raw_digits)
        variants.add(f"0{raw_digits}")
        variants.add(f"91{raw_digits}")
        variants.add(f"+91{raw_digits}")
        variants.add(f"+{raw_digits}")
        
    return sorted(list(variants))

def normalize_name(name: str) -> str:
    """
    Normalizes patient names consistently for duplicate comparison:
    - Trims leading and trailing whitespace.
    - Collapses repeated internal spaces into a single space.
    - Uses lowercase for case-insensitive comparison.
    """
    if not name:
        return ""
    return re.sub(r'\s+', ' ', name.strip()).lower()

def names_match(name1: str, name2: str) -> bool:
    """
    Checks if two patient names match according to Rule C duplicate rules.
    """
    return normalize_name(name1) == normalize_name(name2)
