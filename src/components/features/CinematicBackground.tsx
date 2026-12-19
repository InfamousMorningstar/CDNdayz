import type { ReactNode } from 'react';

interface CinematicBackgroundProps {
  children: ReactNode;
  backgroundImageSrc?: string;
  backgroundFit?: 'cover' | 'contain';
  backgroundPosition?: string;
}

export function CinematicBackground({
  children,
  backgroundImageSrc = '/Images/S3F8X.jpg',
  backgroundFit = 'cover',
  backgroundPosition = 'center',
}: CinematicBackgroundProps) {
  return (
    <div className="v2-page-frame">
      <div
        className="v2-page-backdrop"
        aria-hidden="true"
        style={{
          backgroundImage: 'url("' + backgroundImageSrc + '")',
          backgroundPosition,
          backgroundSize: backgroundFit,
        }}
      />
      {children}
    </div>
  );
}
