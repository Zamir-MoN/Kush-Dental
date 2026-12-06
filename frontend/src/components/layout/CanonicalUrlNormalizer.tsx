import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Client-side Canonical URL Normalizer.
 * Enforces canonical URL rules in the browser:
 * 1. Strips trailing slashes from all subroutes (e.g. /about/ -> /about)
 * 2. Normalizes uppercase characters in public routes to lowercase (e.g. /About -> /about)
 * 3. Preserves query parameters (?utm_source=...) and hash fragments (#section)
 * 4. Excludes staff portal routes (/staff/...) to maintain exact auth/session state
 */
export const CanonicalUrlNormalizer = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const { pathname, search, hash } = location;

    // Skip root apex
    if (!pathname || pathname === '/') {
      return;
    }

    // Skip staff portal routes to avoid altering dynamic internal tokens/UUIDs
    if (pathname.startsWith('/staff')) {
      return;
    }

    let normalized = pathname;

    // Strip trailing slashes on subroutes
    if (normalized.endsWith('/')) {
      normalized = normalized.replace(/\/+$/, '');
      if (!normalized) normalized = '/';
    }

    // Normalize public routes to lowercase
    if (/[A-Z]/.test(normalized)) {
      normalized = normalized.toLowerCase();
    }

    if (normalized !== pathname) {
      navigate(`${normalized}${search}${hash}`, { replace: true });
    }
  }, [location, navigate]);

  return null;
};

