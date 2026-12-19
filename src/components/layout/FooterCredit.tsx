'use client';

import type { PointerEvent } from 'react';

function positionSpotlight(event: PointerEvent<HTMLAnchorElement>) {
  if (event.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { offsetX, offsetY } = event.nativeEvent;
  event.currentTarget.style.setProperty('--credit-x', `${offsetX}px`);
  event.currentTarget.style.setProperty('--credit-y', `${offsetY}px`);
}

export function FooterCredit() {
  return (
    <a
      className="v2-footer-credit"
      href="https://ahmxdtechnologies.ca/"
      target="_blank"
      rel="noopener noreferrer"
      onPointerMove={positionSpotlight}
    >
      Designed and Engineered by AHMXD Technologies
    </a>
  );
}
