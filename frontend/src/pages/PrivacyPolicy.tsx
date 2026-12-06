import { LegalPage } from './LegalPage';
import { privacyPolicyMarkdown } from '../content/privacyPolicy';

export const PrivacyPolicy = () => {
  return (
    <LegalPage
      title="Privacy Policy"
      canonicalPath="/privacy-policy"
      description="Privacy Policy for Kush Dental Clinic in Bengaluru. Learn how we handle your personal data, inquiries, and patient privacy under applicable Indian regulations."
      markdownContent={privacyPolicyMarkdown}
    />
  );
};
