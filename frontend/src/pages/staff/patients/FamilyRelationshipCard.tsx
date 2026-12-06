import React from 'react';
import { Users, ChevronRight } from 'lucide-react';

export interface FamilyMember {
  id: string;
  displayId?: string;
  fullName: string;
  phone: string;
  isFamilyHead: boolean;
}

export interface FamilyGroup {
  id: string;
  canonicalPhone: string;
  headPatientId?: string | null;
  members: FamilyMember[];
}

export interface FamilyRelationshipCardProps {
  currentPatientId: string;
  isFamilyHead?: boolean;
  familyId?: string | null;
  family?: FamilyGroup | null;
  onNavigateToHead?: (headId: string) => void;
  isLoading?: boolean;
}

export const FamilyRelationshipCard: React.FC<FamilyRelationshipCardProps> = ({
  currentPatientId,
  isFamilyHead = false,
  familyId,
  family,
  onNavigateToHead,
  isLoading = false,
}) => {
  // If patient has no family relationship, omit card (no fabricated link)
  if (!familyId && !isFamilyHead) {
    return null;
  }

  // Case 1: Current patient is the Family Head
  if (isFamilyHead) {
    return (
      <div 
        data-testid="family-head-indicator"
        className="inline-flex items-center gap-2.5 px-3.5 py-2 bg-[#FAF3E0] border border-[#DCA51B]/40 rounded-xl text-left flex-shrink-0"
      >
        <div className="h-7 w-7 rounded-lg bg-[#E5B22D]/20 flex items-center justify-center flex-shrink-0 text-[#8C6B14]">
          <Users className="w-3.5 h-3.5 text-[#8C6B14]" />
        </div>
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#8C6B14]">
            Family Status
          </span>
          <span className="text-xs font-bold text-zinc-900">
            Family Head
          </span>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div 
        data-testid="family-card-loading"
        className="flex items-center gap-2 px-3 py-2 bg-white/50 border border-zinc-200 rounded-xl text-xs text-zinc-400 animate-pulse"
      >
        <Users className="w-4 h-4 text-zinc-300" />
        <span>Loading family...</span>
      </div>
    );
  }

  // Resolve Family Head member
  const headMember = family?.members?.find(
    (m) => (family.headPatientId && m.id === family.headPatientId) || m.isFamilyHead
  );

  // If head member cannot be resolved or is invalid, show graceful fallback
  if (!headMember || !headMember.id || headMember.id === currentPatientId) {
    return (
      <div 
        data-testid="family-member-fallback"
        className="inline-flex items-center gap-2.5 px-3.5 py-2 bg-white/80 border border-zinc-200 rounded-xl text-left flex-shrink-0"
      >
        <Users className="w-4 h-4 text-zinc-400" />
        <div className="text-xs text-zinc-600">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">Family Member</span>
          <span>Family record linked</span>
        </div>
      </div>
    );
  }

  // Case 2: Family member with valid Family Head
  return (
    <div
      data-testid="family-relationship-card"
      role="button"
      tabIndex={0}
      onClick={() => onNavigateToHead?.(headMember.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNavigateToHead?.(headMember.id);
        }
      }}
      className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white/90 hover:bg-white border border-[#DCA51B]/40 hover:border-[#DCA51B] rounded-xl shadow-xs hover:shadow-sm transition-all duration-150 cursor-pointer group flex-shrink-0 max-w-full sm:max-w-xs text-left"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-8 w-8 rounded-lg bg-[#FAF3E0] border border-[#DCA51B]/30 flex items-center justify-center flex-shrink-0 text-[#8C6B14] group-hover:scale-105 transition-transform">
          <Users className="w-4 h-4 text-[#8C6B14]" />
        </div>
        <div className="min-w-0">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#8C6B14]">
            Belongs to this family
          </span>
          <p className="text-sm font-bold text-zinc-900 truncate group-hover:text-[#8C6B14] transition-colors">
            {headMember.fullName}
          </p>
          <p className="text-[11px] text-zinc-500 truncate">
            Family Head · <span className="underline decoration-[#DCA51B]/60 group-hover:decoration-[#DCA51B]">View profile</span>
          </p>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-[#8C6B14] group-hover:translate-x-0.5 transition-all flex-shrink-0 ml-1" />
    </div>
  );
};
