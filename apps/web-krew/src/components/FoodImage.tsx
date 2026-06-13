import { useState } from 'react';
import { UtensilsCrossed } from './icons';

/**
 * Food/restaurant photo with graceful fallback to a tinted icon tile when the
 * photo URL is missing or fails to load. Fades in once loaded.
 */
export default function FoodImage({
  src,
  alt = '',
  className = '',
  rounded = 'rounded-lg',
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  rounded?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const show = !!src && !failed;

  return (
    <div className={`relative overflow-hidden bg-card flex items-center justify-center ${rounded} ${className}`}>
      {show ? (
        <img
          src={src as string}
          alt={alt}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : (
        <UtensilsCrossed size={18} className="text-muted" />
      )}
    </div>
  );
}
