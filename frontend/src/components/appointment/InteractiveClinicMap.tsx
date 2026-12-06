import React from 'react';
import { Navigation, Phone } from 'lucide-react';
import { CLINIC_INFO } from '../../data/clinic.ts';

export const InteractiveClinicMap: React.FC = () => {
  return (
    <div className="relative w-full h-full min-h-[340px] sm:min-h-[420px] lg:min-h-[460px] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xl border border-border/40 flex flex-col bg-white">
      
      {/* Real Interactive Map Frame - fills entire top section */}
      <div className="relative w-full flex-1 min-h-[190px] sm:min-h-[220px] overflow-hidden bg-[#f0ede6]">
        <iframe
          title="Kush Dental Clinic Location"
          src={CLINIC_INFO.mapEmbedUrl}
          className="w-full h-full border-0 absolute inset-0 grayscale-[25%] contrast-[1.05]"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>

      {/* Clean Bottom Info & Directions Bar */}
      <div className="bg-white p-4 sm:p-6 border-t border-border/30 flex flex-col gap-2.5 sm:gap-3.5 shrink-0">
        <div>
          <h4 className="font-display font-bold text-sm sm:text-base text-tertiary">{CLINIC_INFO.name}</h4>
          <p className="text-neutral text-[11px] sm:text-xs leading-snug mt-0.5">
            {CLINIC_INFO.addressLine}, {CLINIC_INFO.city} {CLINIC_INFO.postalCode}
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-xs border-t border-border/30 pt-2 text-neutral">
          <Phone className="w-3.5 h-3.5 text-secondary shrink-0" />
          <span>{CLINIC_INFO.phoneFormatted}</span>
        </div>

        <a 
          href={CLINIC_INFO.mapUrl} 
          target="_blank" 
          rel="noopener noreferrer"
          className="btn-gold-luxury w-full py-2.5 sm:py-3 px-4 text-xs flex items-center justify-center gap-2 text-center whitespace-nowrap"
        >
          <Navigation className="w-3.5 h-3.5 shrink-0" />
          <span>Get Directions</span>
        </a>
      </div>

    </div>
  );
};
