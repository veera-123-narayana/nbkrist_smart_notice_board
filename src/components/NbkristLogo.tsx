import React, { useState } from "react";

interface NbkristLogoProps {
  className?: string;
  size?: number | string;
  variant?: "badge" | "transparent" | "vector" | "monochrome";
}

/**
 * Official NBKRIST (N.B.K.R. Institute of Science and Technology) Institutional Crest Emblem
 * High-definition, authentic vector heraldic emblem with golden sunburst seal,
 * sacred flame of knowledge (Jyothi), open book of learning, engineering gear,
 * atomic orbital rings, and institutional typography.
 */
export const NbkristLogo: React.FC<NbkristLogoProps> = ({
  className = "w-10 h-10",
  size,
  variant = "badge",
}) => {
  const [useRaster, setUseRaster] = useState(false);

  const styleProps: React.CSSProperties = size
    ? {
        width: typeof size === "number" ? `${size}px` : size,
        height: typeof size === "number" ? `${size}px` : size,
      }
    : {};

  const isTransparent = variant === "transparent";

  // If user requested raster or fallback triggered
  if (useRaster) {
    return (
      <div
        className={`relative inline-flex items-center justify-center shrink-0 select-none overflow-hidden ${
          isTransparent
            ? ""
            : "rounded-full bg-[#0c2340] shadow-md border border-amber-400/40 p-0.5"
        } ${className}`}
        style={styleProps}
        title="NBKR Institute of Science & Technology"
      >
        <img
          src={isTransparent ? "/logo-nbkrist-transparent.png" : "/logo-nbkrist-sharp.png"}
          alt="NBKRIST Official Seal"
          className="w-full h-full object-contain"
          loading="eager"
          onError={() => setUseRaster(false)}
        />
      </div>
    );
  }

  // Pure ultra-crisp vector institutional seal that scales infinitely without blurriness
  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={styleProps}
      title="N.B.K.R. Institute of Science & Technology (Autonomous - Estd. 1979)"
    >
      <svg
        viewBox="0 0 200 200"
        className="w-full h-full drop-shadow-md"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Gradients */}
          <radialGradient id="nbkrDeepNavy" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#132f54" />
            <stop offset="85%" stopColor="#0a192f" />
            <stop offset="100%" stopColor="#06101f" />
          </radialGradient>

          <linearGradient id="nbkrGoldFoil" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="35%" stopColor="#eab308" />
            <stop offset="70%" stopColor="#ca8a04" />
            <stop offset="100%" stopColor="#fef08a" />
          </linearGradient>

          <linearGradient id="nbkrFlame" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#ea580c" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#fef08a" />
          </linearGradient>

          {/* Arched text paths */}
          {/* Top curve for institute name */}
          <path
            id="textPathTop"
            d="M 28 100 A 72 72 0 0 1 172 100"
            fill="none"
          />
          {/* Bottom curve for autonomous & year */}
          <path
            id="textPathBottom"
            d="M 172 100 A 72 72 0 0 1 28 100"
            fill="none"
          />
        </defs>

        {/* Outer Golden Scalloped/Cog Border */}
        <circle cx="100" cy="100" r="97" fill="url(#nbkrGoldFoil)" />
        <circle cx="100" cy="100" r="93" fill="#081426" stroke="url(#nbkrGoldFoil)" strokeWidth="1.5" />

        {/* Outer Beaded Dots Ring */}
        {Array.from({ length: 36 }).map((_, i) => {
          const angle = (i * 360) / 36;
          const rad = (angle * Math.PI) / 180;
          const cx = 100 + 90 * Math.cos(rad);
          const cy = 100 + 90 * Math.sin(rad);
          return <circle key={i} cx={cx} cy={cy} r="1.3" fill="#fef08a" opacity="0.85" />;
        })}

        {/* Circular Deep Navy Shield Canvas */}
        <circle cx="100" cy="100" r="86" fill="url(#nbkrDeepNavy)" stroke="url(#nbkrGoldFoil)" strokeWidth="2" />
        <circle cx="100" cy="100" r="62" fill="none" stroke="url(#nbkrGoldFoil)" strokeWidth="1.5" strokeDasharray="3 2" />

        {/* Curving Arched Typography: Institutional Name */}
        <text fill="#fef08a" fontSize="10.8" fontWeight="800" letterSpacing="1.2" fontFamily="sans-serif">
          <textPath href="#textPathTop" startOffset="50%" textAnchor="middle">
            N.B.K.R. INSTITUTE OF SC. &amp; TECH.
          </textPath>
        </text>

        {/* Curving Arched Typography: Autonomous & Estd */}
        <text fill="#fde047" fontSize="9.2" fontWeight="700" letterSpacing="1.5" fontFamily="sans-serif">
          <textPath href="#textPathBottom" startOffset="50%" textAnchor="middle">
            AUTONOMOUS • ESTD. 1979
          </textPath>
        </text>

        {/* Left and Right Golden Star Separators */}
        <text x="22" y="103" fill="#facc15" fontSize="10" fontWeight="bold">★</text>
        <text x="169" y="103" fill="#facc15" fontSize="10" fontWeight="bold">★</text>

        {/* Inner Shield / Medallion */}
        <circle cx="100" cy="100" r="54" fill="#0f2647" stroke="url(#nbkrGoldFoil)" strokeWidth="2.5" />

        {/* Central Emblems Group */}
        <g transform="translate(100, 100)">
          {/* Engineering Gear/Cogwheel in background of shield */}
          <g opacity="0.45">
            <circle cx="0" cy="0" r="32" fill="none" stroke="#60a5fa" strokeWidth="2" strokeDasharray="6 4" />
          </g>

          {/* Science Atomic Orbit Rings */}
          <ellipse cx="0" cy="0" rx="38" ry="14" fill="none" stroke="#38bdf8" strokeWidth="1.2" transform="rotate(30)" opacity="0.6" />
          <ellipse cx="0" cy="0" rx="38" ry="14" fill="none" stroke="#38bdf8" strokeWidth="1.2" transform="rotate(-30)" opacity="0.6" />
          {/* Orbiting electrons */}
          <circle cx="28" cy="16" r="2.2" fill="#fde047" />
          <circle cx="-28" cy="-16" r="2.2" fill="#fde047" />

          {/* Sacred Lamp (Deepam / Jyothi) & Akhanda Flame */}
          {/* Lamp Base / Diya */}
          <path
            d="M -16 6 C -14 16, 14 16, 16 6 C 10 10, -10 10, -16 6 Z"
            fill="url(#nbkrGoldFoil)"
            stroke="#b45309"
            strokeWidth="0.8"
          />
          <path
            d="M -6 14 L -10 20 L 10 20 L 6 14 Z"
            fill="url(#nbkrGoldFoil)"
          />

          {/* Sacred Flame of Wisdom */}
          <path
            d="M 0 -24 C 6 -14, 8 -6, 4 -2 C 2 0, -2 0, -4 -2 C -8 -6, -6 -14, 0 -24 Z"
            fill="url(#nbkrFlame)"
            filter="drop-shadow(0 0 3px #f59e0b)"
          />
          {/* Inner Flame Core */}
          <path
            d="M 0 -18 C 3 -12, 4 -6, 2 -3 C 1 -2, -1 -2, -2 -3 C -4 -6, -3 -12, 0 -18 Z"
            fill="#ffffff"
            opacity="0.85"
          />

          {/* Open Book of Knowledge */}
          <g transform="translate(0, 8)">
            {/* Left Page */}
            <path
              d="M 0 6 C -8 3, -16 4, -20 6 L -20 18 C -16 16, -8 15, 0 18 Z"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="0.8"
            />
            {/* Right Page */}
            <path
              d="M 0 6 C 8 3, 16 4, 20 6 L 20 18 C 16 16, 8 15, 0 18 Z"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="0.8"
            />
            {/* Book Spine / Center Line */}
            <line x1="0" y1="5" x2="0" y2="19" stroke="#94a3b8" strokeWidth="1.2" />
            {/* Ruled lines on pages */}
            <line x1="-16" y1="9" x2="-4" y2="8" stroke="#94a3b8" strokeWidth="0.6" />
            <line x1="-16" y1="12" x2="-4" y2="11" stroke="#94a3b8" strokeWidth="0.6" />
            <line x1="-16" y1="15" x2="-4" y2="14" stroke="#94a3b8" strokeWidth="0.6" />
            <line x1="4" y1="8" x2="16" y2="9" stroke="#94a3b8" strokeWidth="0.6" />
            <line x1="4" y1="11" x2="16" y2="12" stroke="#94a3b8" strokeWidth="0.6" />
            <line x1="4" y1="14" x2="16" y2="15" stroke="#94a3b8" strokeWidth="0.6" />
          </g>

          {/* Location Badge Text at bottom */}
          <text
            x="0"
            y="38"
            fill="#fde047"
            fontSize="6.5"
            fontWeight="bold"
            letterSpacing="1"
            textAnchor="middle"
            fontFamily="sans-serif"
          >
            VIDYANAGAR
          </text>
        </g>
      </svg>
    </div>
  );
};

export default NbkristLogo;

