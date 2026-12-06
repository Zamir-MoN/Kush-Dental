import { ShieldCheck, Microscope, HeartHandshake } from 'lucide-react';

export const EditorialStandards = () => {
  const pillars = [
    {
      icon: ShieldCheck,
      title: "Peer-Reviewed Clinical Evidence",
      description: "Grounded in contemporary dental research and clinical literature."
    },
    {
      icon: Microscope,
      title: "Biomimetic & Conservative",
      description: "Minimally invasive care that preserves natural enamel vitality."
    },
    {
      icon: HeartHandshake,
      title: "Specialist Authored & Verified",
      description: "Authored by practicing dental surgeons with real case studies."
    }
  ];

  return (
    <div className="my-8 sm:my-16 p-5 sm:p-10 rounded-2xl sm:rounded-3xl luxury-card shadow-sm">
      <div className="text-center max-w-xl mx-auto mb-5 sm:mb-10">
        <span className="text-[#DCA51B] font-bold text-[10.5px] sm:text-xs uppercase tracking-[0.2em] block mb-1.5 sm:mb-2 font-sans">
          OUR EDITORIAL OBLIGATION
        </span>
        <h3 className="font-serif font-bold text-2xl sm:text-3xl text-[#141518]">
          Rigorous Clinical Standards
        </h3>
        <div className="w-12 h-0.5 bg-[#DCA51B] mx-auto mt-2.5 sm:mt-3 rounded-full" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-8">
        {pillars.map((pillar, idx) => {
          const Icon = pillar.icon;
          return (
            <div key={idx} className="flex flex-row md:flex-col items-start md:items-center text-left md:text-center gap-3.5 md:gap-0 p-2 sm:p-4 group">
              <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#FAF7F2] border border-[#DCA51B]/30 flex items-center justify-center text-[#DCA51B] group-hover:bg-[#DCA51B] group-hover:text-[#141518] transition-all duration-300 mb-0 md:mb-4 shadow-sm shrink-0">
                <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h4 className="font-serif font-bold text-sm sm:text-base text-[#141518] mb-0.5 sm:mb-2">
                  {pillar.title}
                </h4>
                <p className="font-sans text-xs sm:text-sm text-zinc-600 leading-snug sm:leading-relaxed font-light">
                  {pillar.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
