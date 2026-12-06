import { LegalPage } from './LegalPage';
import { termsOfServiceMarkdown } from '../content/termsOfService';

export const TermsOfService = () => {
  return (
    <LegalPage
      title="Terms of Service"
      canonicalPath="/terms-of-service"
      description="Terms of Service governing the use of the Kush Dental Clinic website, digital services, and treatment inquiry submissions in Bengaluru, Karnataka."
      markdownContent={termsOfServiceMarkdown}
    />
  );
};
