import { useRef } from 'react';
import { useScrollReveal } from '../../hooks/useGsap';


export const AboutOrigin = () => {
  const sectionRef = useRef<HTMLElement>(null);
  useScrollReveal(sectionRef);

  return (
    <section id="origin" ref={sectionRef} className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-12 py-10 sm:py-14 lg:py-16 scroll-mt-24 sm:scroll-mt-28">
      <div className="luxury-card rounded-3xl p-6 sm:p-10 lg:p-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
          
          <div className="reveal-up order-2 lg:order-1 h-[260px] sm:h-[320px] lg:h-[360px] rounded-2xl overflow-hidden border border-[#E8E2D5] shadow-md group">
            <img 
              alt="Dentist reviewing digital dental x-rays with a patient during a consultation at Kush Dental Clinic" 
              loading="lazy"
              decoding="async"
              width="800"
              height="600"
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" 
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuBHPWq6rHGZhWi_EAVZKnyrDqxC5UaxXG3PTtPJ1NPs94Qq8_gJxu2Nf7ihqAKeaE8Y-4ySWjTmADWdX0oyYZbr_N1eesjqvhcXFQ9Y8eFL8GtB13MyWBkszZmP7N9RND9BU_teQHa6kPUao0o92Y6kRaQ3pcxwORMXePkTNBIdzYNKn7Xp_nhioAx57l65bschDeRAcJPAb0SYNfrrUhP8Ey2nQdqM-eN6vg9lP9PqBWvo74h65ES2"
            />
          </div>

          <div className="reveal-up order-1 lg:order-2">


            <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-zinc-900 mb-6 leading-tight">
              Gentle Dental Care with a <span className="italic font-normal text-[#8C5D00]">Human Touch.</span>
            </h2>

            <p className="font-sans text-base text-zinc-600 leading-relaxed font-light">
              We founded Kush Dental Clinic to make every visit relaxed, comfortable, and welcoming. From routine cleanings to smile makeovers, our focus is always on your comfort and long-term oral health.
            </p>
          </div>

        </div>
      </div>
    </section>
  );
};
