import React, { useState } from "react";

interface NbkristLogoProps {
  className?: string;
  size?: number | string;
  variant?: "badge" | "transparent" | "monochrome";
}

/**
 * Official NBKRIST (N.B.K.R. Institute of Science and Technology) Crest Emblem
 * Renders the authentic institutional seal with high fidelity.
 */
export const NbkristLogo: React.FC<NbkristLogoProps> = ({
  className = "w-10 h-10",
  size,
  variant = "badge",
}) => {
  const [imageError, setImageError] = useState(false);

  const styleProps: React.CSSProperties = size
    ? {
        width: typeof size === "number" ? `${size}px` : size,
        height: typeof size === "number" ? `${size}px` : size,
      }
    : {};

  const isTransparent = variant === "transparent";

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none overflow-hidden ${
        isTransparent
          ? ""
          : "rounded-full bg-white shadow-md border border-slate-200/90 p-0.5"
      } ${className}`}
      style={styleProps}
      title="NBKR Institute of Science & Technology"
    >
      <img
        src={isTransparent ? "/logo-nbkrist-transparent.png" : "/logo-nbkrist.png"}
        alt="NBKRIST Official Seal"
        className="w-full h-full object-contain"
        loading="eager"
        onError={(e) => {
          if (!imageError) {
            setImageError(true);
            (e.currentTarget as HTMLImageElement).src = "/logo-nbkrist-official.jpg";
          }
        }}
      />
    </div>
  );
};

export default NbkristLogo;
