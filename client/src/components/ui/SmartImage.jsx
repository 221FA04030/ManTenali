import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '../../lib/cn.js';

/**
 * Content image with the loading behaviour every photo should have:
 * - `width`/`height` (the intrinsic ratio) so the page never jumps when it arrives;
 * - lazy loading below the fold, or `priority` for the main image at the top
 *   (eager + high fetch priority);
 * - async decoding, so a large photo never blocks a tap or scroll;
 * - a soft tinted box while it loads (no spinner over every photo);
 * - a calm fallback when the image can't be loaded.
 * Pass Cloudinary-sized URLs (lib/cloudinary.js `cldUrl`).
 */
export function SmartImage({ src, alt = '', width, height, priority = false, className, imgClassName, fallback }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      fallback ?? (
        <div
          className={cn('flex items-center justify-center bg-primary-light text-primary/50', className)}
          style={width && height ? { aspectRatio: `${width} / ${height}` } : undefined}
          role={alt ? 'img' : undefined}
          aria-label={alt || undefined}
        >
          <ImageOff className="h-6 w-6" aria-hidden="true" />
        </div>
      )
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      {...{ fetchpriority: priority ? 'high' : 'auto' }}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('bg-primary-light', className, imgClassName)}
    />
  );
}
