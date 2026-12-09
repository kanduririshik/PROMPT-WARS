import React from 'react';

interface DrishtiLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

/**
 * Original lightweight vector logo for Drishti combining:
 * 1) Emerald scanning frame corners
 * 2) Stylized eye
 * 3) Magnifying glass lens & handle
 */
export function DrishtiLogo({
  size = 38,
  className = '',
  animated = false,
}: DrishtiLogoProps) {
  return (
    <div
      className={`relative inline-flex items-center justify-center ${
        animated ? 'animate-logo-float' : ''
      } ${className}`}
      style={{ width: size, height: size }}
    >
      {animated && (
        <span
          aria-hidden={true}
          className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#111111]/35 animate-ring-pulse"
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Drishti logo"
        className="relative z-10"
      >
        <path
          d="M8 15V10C8 8.89543 8.89543 8 10 8H15"
          stroke="#111111"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M33 8H38C39.1046 8 40 8.89543 40 10V15"
          stroke="#111111"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M8 33V38C8 39.1046 8.89543 40 10 40H15"
          stroke="#111111"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M9.5 23.5C13 17.5 18.2 14.5 23.5 14.5C28.8 14.5 34 17.5 37.5 23.5C34 29.5 28.8 32.5 23.5 32.5C18.2 32.5 13 29.5 9.5 23.5Z"
          fill="#FAF7F0"
          stroke="#111111"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <circle
          cx="23.5"
          cy="23.5"
          r="5.5"
          fill="#111111"
          stroke="#111111"
          strokeWidth="2"
        />
        <circle cx="25.2" cy="21.8" r="1.6" fill="#F3EEE3" />
        <path
          d="M28 28L39.5 39.5"
          stroke="#111111"
          strokeWidth="3.3"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
