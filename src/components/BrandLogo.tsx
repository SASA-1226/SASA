import React from 'react';
import luxuryIconImg from '../assets/images/sasamind_luxury_icon_1797339255436.jpg';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'hero';
  showWordmark?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  if (size === 'hero') {
    return (
      <div className={`inline-flex flex-col items-center gap-3 ${className}`}>
        <div className="relative p-[1.5px] rounded-[22px] bg-gradient-to-br from-amber-300/75 via-amber-500/35 to-emerald-400/50 shadow-[0_12px_36px_-10px_rgba(217,119,6,0.38)]">
          <img
            src={luxuryIconImg}
            alt="SasaMind AI"
            className="w-20 h-20 md:w-24 md:h-24 rounded-[20px] object-cover block bg-[#0B0E14]"
          />
        </div>
        {showWordmark && (
          <div dir="ltr" className="text-center">
            <div className="font-display text-2xl font-extrabold tracking-tight bg-gradient-to-r from-amber-200 via-amber-400 to-emerald-300 dark:from-amber-200 dark:via-amber-400 dark:to-emerald-300 bg-clip-text text-transparent drop-shadow-sm">
              SasaMind AI
            </div>
          </div>
        )}
      </div>
    );
  }

  const imgBox =
    size === 'sm'
      ? 'w-8 h-8 rounded-xl'
      : 'w-9 h-9 rounded-xl';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <span className="relative p-[1px] rounded-[13px] bg-gradient-to-br from-amber-300/75 via-amber-500/40 to-emerald-400/50 shadow-sm shrink-0">
        <img
          src={luxuryIconImg}
          alt="SasaMind AI"
          className={`${imgBox} object-cover block bg-[#0B0E14]`}
        />
      </span>
      {showWordmark && (
        <span
          dir="ltr"
          className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          Sasa<span className="text-amber-600 dark:text-amber-300">Mind</span>{' '}
          <span className="text-emerald-600 dark:text-emerald-400 font-bold">AI</span>
        </span>
      )}
    </span>
  );
};
