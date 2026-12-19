import Image from 'next/image';
import { DepthScene } from '@/components/motion/DepthScene';

export function HeroLandscape() {
  return (
    <DepthScene className="v2-hero-stage" aria-hidden="true">
      <div className="v2-hero-scene">
        <Image
          src="/Images/frontier-v2.webp"
          alt=""
          fill
          preload
          sizes="(max-width: 760px) 100vw, (max-width: 1392px) 96vw, 1344px"
          className="v2-hero-image"
        />
      </div>
    </DepthScene>
  );
}
