import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from 'lucide-react';
import { uploadImage, checkFile, ALLOWED_TYPES, UPLOAD_LIMITS } from '../../media/api.js';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { AppleIcon } from '../../../components/ui/GreenAppleLoader.jsx';

const PURPOSE = 'listing_photo';

/**
 * Several photos for an ad: pick one or many, each is checked (JPEG/PNG/WebP,
 * 5 MB) and sent straight to Cloudinary with a server signature (no secret in
 * the browser). Previews can be moved left/right (the first is the cover) or removed.
 */
export function PhotoManager({ value = [], onChange, max = 10, error }) {
  const { t } = useTranslation();
  const inputId = useId();
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState(null);
  const latest = useRef(value);
  latest.current = value;
  const maxMb = Math.round(UPLOAD_LIMITS[PURPOSE] / (1024 * 1024));

  async function addFiles(files) {
    setProblem(null);
    const room = max - latest.current.length;
    const list = [...files].slice(0, Math.max(0, room));
    if (files.length > room) setProblem(t('market.form.photosMax', { max }));
    for (const file of list) {
      const bad = checkFile(file, PURPOSE);
      if (bad) {
        setProblem(t(bad, { mb: maxMb }));
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const img = await uploadImage(file, PURPOSE);
        onChange([...latest.current, img]);
      } catch (err) {
        setProblem(t(err.code === 'SERVICE_UNAVAILABLE' ? 'upload.unavailable' : errorMessageKey(err)));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  const move = (i, d) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const removeAt = (i) => onChange(value.filter((_, j) => j !== i));

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {value.map((img, i) => (
          <li key={img.publicId} className="relative overflow-hidden rounded-xl bg-primary-light ring-1 ring-line">
            <img src={cldUrl(img.url, { w: 240, h: 240 })} alt={t('market.form.photoN', { n: i + 1 })} width={240} height={240} className="aspect-square w-full object-cover" />
            {i === 0 && <span className="absolute left-1 top-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">{t('market.form.cover')}</span>}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/45 p-1">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="flex h-8 w-8 items-center justify-center rounded-full text-white disabled:opacity-30" aria-label={t('market.form.moveLeft', { n: i + 1 })}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => removeAt(i)} className="flex h-8 w-8 items-center justify-center rounded-full text-white" aria-label={t('market.form.removePhoto', { n: i + 1 })}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="flex h-8 w-8 items-center justify-center rounded-full text-white disabled:opacity-30" aria-label={t('market.form.moveRight', { n: i + 1 })}>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`up-${i}`} className="flex aspect-square items-center justify-center rounded-xl bg-primary-light ring-1 ring-line" aria-busy="true">
            <AppleIcon size="md" />
          </li>
        ))}
        {value.length + uploading < max && (
          <li>
            <label
              htmlFor={inputId}
              className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-primary/40 bg-white text-center text-[12px] font-semibold text-primary hover:bg-primary-light/50 focus-within:ring-2 focus-within:ring-primary"
            >
              <ImagePlus className="h-6 w-6" aria-hidden="true" />
              {t('market.form.addPhotos')}
              <input
                ref={inputRef}
                id={inputId}
                type="file"
                accept={ALLOWED_TYPES.join(',')}
                multiple
                className="sr-only"
                onChange={(e) => {
                  addFiles(e.target.files ?? []);
                  e.target.value = '';
                }}
              />
            </label>
          </li>
        )}
      </ul>
      <p className="text-xs text-meta">{t('market.form.photosHint', { max, mb: maxMb })}</p>
      {(problem || error) && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {problem || error}
        </p>
      )}
    </div>
  );
}
