import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { iconFor } from '../marketUtils.js';

/**
 * Swipeable photos (scroll snap, no script per frame) with a counter; tap a thumbnail to jump.
 * `compact` (hostels and rentals): a shorter frame, and a short band when there are no photos.
 */
export function ListingImageGallery({ images, title, category, compact = false }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const Icon = iconFor(category);
  if (!images?.length) {
    return (
      <div className={`flex w-full items-center justify-center rounded-2xl bg-primary-light text-primary/50 ${compact ? 'h-28 sm:h-36' : 'aspect-[4/3] sm:aspect-[16/9]'}`}>
        <Icon className={compact ? 'h-10 w-10' : 'h-14 w-14'} aria-hidden="true" />
        <span className="sr-only">{t('market.noPhotos')}</span>
      </div>
    );
  }
  const go = (i) => {
    setIndex(i);
    document.getElementById(`mk-photo-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <ul
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-black/5"
          aria-label={t('market.photosOf', { title })}
          onScroll={(e) => {
            const el = e.currentTarget;
            setIndex(Math.round(el.scrollLeft / el.clientWidth));
          }}
        >
          {images.map((img, i) => (
            <li key={img.publicId} id={`mk-photo-${i}`} className="w-full shrink-0 snap-center">
              <SmartImage
                src={cldUrl(img.url, { w: 960, h: 720, crop: 'limit' })}
                alt={t('market.photoNOf', { n: i + 1, total: images.length, title })}
                width={960}
                height={720}
                priority={i === 0}
                className={`w-full object-contain ${compact ? 'aspect-[16/10] max-h-[320px] sm:aspect-[16/9]' : 'aspect-[4/3] sm:aspect-[16/9]'}`}
              />
            </li>
          ))}
        </ul>
        {images.length > 1 && (
          <>
            <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white" aria-hidden="true">
              {index + 1} / {images.length}
            </span>
            {/* Swipe indicators (the thumbnails below are the buttons). */}
            <span className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5" aria-hidden="true">
              {images.map((img, i) => (
                <span key={img.publicId} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/60'} shadow-[0_0_2px_rgba(0,0,0,0.5)]`} />
              ))}
            </span>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {images.map((img, i) => (
            <button
              key={img.publicId}
              type="button"
              onClick={() => go(i)}
              aria-label={t('market.showPhoto', { n: i + 1 })}
              aria-current={i === index ? 'true' : undefined}
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg ring-2 ${i === index ? 'ring-primary' : 'ring-transparent opacity-70'}`}
            >
              <img src={cldUrl(img.url, { w: 112, h: 112 })} alt="" width={56} height={56} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
