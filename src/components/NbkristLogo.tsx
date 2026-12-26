import React from "react";

interface NbkristLogoProps {
  className?: string;
  size?: number | string;
  variant?: "badge" | "transparent" | "vector" | "monochrome";
}

const NBKRIST_LOGO_SRC = "/assets/aistudio/images_3cf892c8.jpg";

/**
 * Official NBKRIST (N.B.K.R. Institute of Science and Technology) Institutional Logo
 */
export const NbkristLogo: React.FC<NbkristLogoProps> = ({
  className = "w-10 h-10",
  size,
  variant = "badge",
}) => {
  const styleProps: React.CSSProperties = size
    ? {
        width: typeof size === "number" ? `${size}px` : size,
        height: typeof size === "number" ? `${size}px` : size,
      }
    : {};

  const isTransparent = variant === "transparent";

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none overflow-hidden rounded-xl ${
        isTransparent ? "bg-white/95" : "bg-white shadow-sm ring-1 ring-slate-200/80"
      } p-0.5 ${className}`}
      style={styleProps}
      title="N.B.K.R. Institute of Science & Technology (Vidyanagar)"
    >
      <img
        src={NBKRIST_LOGO_SRC}
        alt="N.B.K.R. Institute of Science & Technology Logo"
        className="w-full h-full object-contain"
        loading="eager"
      />
    </div>
  );
};

export default NbkristLogo;
