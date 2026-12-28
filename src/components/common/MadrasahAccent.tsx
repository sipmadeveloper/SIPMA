import React from 'react';

/**
 * Geometric 8-point Madrasah star / Khatam medallion.
 * Drawn as crisp vector linework for institutional symmetry without heavy fills or blur blobs.
 */
export const MadrasahStarEmblem: React.FC<{
  className?: string;
  strokeColor?: string;
}> = ({ className = 'w-4 h-4', strokeColor = 'currentColor' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M12 2L14.9 6.6L20.1 6.1L18.4 11L22 14.9L16.9 16.4L15.6 21.5L12 17.6L8.4 21.5L7.1 16.4L2 14.9L5.6 11L3.9 6.1L9.1 6.6L12 2Z"
      stroke={strokeColor}
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <rect
      x="9.5"
      y="9.5"
      width="5"
      height="5"
      transform="rotate(45 12 12)"
      fill={strokeColor}
      fillOpacity="0.85"
    />
  </svg>
);

/**
 * Symmetrical bounded horizontal divider combining deep emerald & warm gold lines
 * around a central Madrasah 8-point star emblem.
 */
export const MadrasahRuleDivider: React.FC<{
  className?: string;
  variant?: 'hero' | 'compact';
}> = ({ className = '', variant = 'hero' }) => {
  const lineWidth = variant === 'hero' ? 'w-14 sm:w-24' : 'w-8 sm:w-12';
  return (
    <div
      className={`inline-flex items-center justify-center gap-2 ${className}`}
      aria-hidden="true"
    >
      <span className={`flex flex-col items-end gap-[3px] ${lineWidth}`}>
        <span className="w-full h-[1.5px] bg-gradient-to-l from-[#eab849] to-[#0d6b52]" />
        <span className="w-3/5 h-[1px] bg-[#eab849]/45" />
      </span>

      <span className="w-6 h-6 rounded-full border border-[#eab849]/65 bg-[#042a20]/80 flex items-center justify-center shrink-0">
        <MadrasahStarEmblem className="w-3.5 h-3.5 text-[#f0c65d]" />
      </span>

      <span className={`flex flex-col items-start gap-[3px] ${lineWidth}`}>
        <span className="w-full h-[1.5px] bg-gradient-to-r from-[#eab849] to-[#0d6b52]" />
        <span className="w-3/5 h-[1px] bg-[#eab849]/45" />
      </span>
    </div>
  );
};

/**
 * Subtle geometric architectural corner/right-side ornament for dark-emerald panels
 * (Landing hero banner & Dashboard statistics overview banners).
 * Pure crisp SVG linework in emerald + warm gold — zero blurry glow orbs.
 */
export const MadrasahGeometricOrnament: React.FC<{
  className?: string;
  position?: 'right' | 'left';
}> = ({ className = '', position = 'right' }) => (
  <svg
    viewBox="0 0 280 280"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`pointer-events-none select-none ${className}`}
    aria-hidden="true"
    style={position === 'left' ? { transform: 'scaleX(-1)' } : undefined}
  >
    {/* Outer arched framing lines */}
    <path
      d="M140 12C210.692 12 268 69.3076 268 140C268 210.692 210.692 268 140 268C69.3076 268 12 210.692 12 140C12 69.3076 69.3076 12 140 12Z"
      stroke="#eab849"
      strokeOpacity="0.24"
      strokeWidth="1"
    />
    <path
      d="M140 30C200.751 30 250 79.2487 250 140C250 200.751 200.751 250 140 250C79.2487 250 30 200.751 30 140C30 79.2487 79.2487 30 140 30Z"
      stroke="#34d399"
      strokeOpacity="0.18"
      strokeWidth="0.9"
      strokeDasharray="4 4"
    />

    {/* Overlapping rotated squares forming an 8-point Islamic Khatam star */}
    <rect
      x="68"
      y="68"
      width="144"
      height="144"
      stroke="#eab849"
      strokeOpacity="0.34"
      strokeWidth="1.2"
    />
    <rect
      x="68"
      y="68"
      width="144"
      height="144"
      transform="rotate(45 140 140)"
      stroke="#eab849"
      strokeOpacity="0.34"
      strokeWidth="1.2"
    />

    {/* Inner secondary octagram */}
    <rect
      x="94"
      y="94"
      width="92"
      height="92"
      stroke="#6ee7b7"
      strokeOpacity="0.22"
      strokeWidth="1"
    />
    <rect
      x="94"
      y="94"
      width="92"
      height="92"
      transform="rotate(45 140 140)"
      stroke="#6ee7b7"
      strokeOpacity="0.22"
      strokeWidth="1"
    />

    {/* Central gold rosette */}
    <path
      d="M140 108L149 131L172 140L149 149L140 172L131 149L108 140L131 131L140 108Z"
      fill="#065f46"
      fillOpacity="0.35"
      stroke="#f0c65d"
      strokeOpacity="0.52"
      strokeWidth="1.1"
    />
    <circle cx="140" cy="140" r="4" fill="#eab849" fillOpacity="0.55" />

    {/* Cardinal gold anchor points */}
    <circle cx="140" cy="12" r="2.5" fill="#eab849" fillOpacity="0.5" />
    <circle cx="268" cy="140" r="2.5" fill="#eab849" fillOpacity="0.5" />
    <circle cx="140" cy="268" r="2.5" fill="#eab849" fillOpacity="0.5" />
    <circle cx="12" cy="140" r="2.5" fill="#eab849" fillOpacity="0.5" />
  </svg>
);
