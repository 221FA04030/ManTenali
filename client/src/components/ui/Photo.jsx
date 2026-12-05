import { useState } from 'react';
import { photo } from '../../lib/photos.js';
import { cn } from '../../lib/cn.js';

/**
 * One of the app's photos (lib/photos.js), filling its box with object-cover.
 * Loads lazily unless `eager`; `sizes` tells the browser which width to pick.
 * If the file is missing or fails, the box keeps its size and shows a plain
 * warm surface instead of a broken image.
 */
export function Photo({ name, alt = '', sizes = '(min-width: 768px) 480px, 100vw', eager = false, className, imgClassName }) {
  const [failed, setFailed] = useState(false);
  const p = photo(name);
  return (
    <span className={cn('block overflow-hidden bg-surface-soft', className)}>
      {p && !failed && (
        <img
          src={p.src}
          srcSet={p.srcSet}
          sizes={sizes}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          // React 18 knows only the lowercase attribute (fetchPriority warns); the spread keeps lint happy.
          {...{ fetchpriority: eager ? 'high' : undefined }}
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className={cn('h-full w-full object-cover', imgClassName)}
        />
      )}
    </span>
  );
}
