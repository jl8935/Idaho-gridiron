import React, { useState } from 'react';

export default function TeamLogo({ src, name, acronym, color, size = 36 }) {
  const [failed, setFailed] = useState(false);

  const initials =
    acronym?.slice(0, 3) ||
    (name || '?')
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  if (!src || failed) {
    return (
      <span
        className="team-logo-fallback"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(10, Math.round(size * 0.34)),
          backgroundColor: color || '#1e293b',
        }}
        aria-hidden="true"
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={name || 'Team logo'}
      width={size}
      height={size}
      loading="lazy"
      className="team-logo-img"
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}
