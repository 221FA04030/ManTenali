import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { OWN_SCREEN } from '../marketUtils.js';

/**
 * /marketplace/browse and /marketplace/category/:category: older addresses of OLX's lists. OLX is
 * now one screen (/marketplace), so these open it with the same category, search and filters
 * (links already shared keep working). Hostels and Rents open their own screens.
 */
export default function MarketplaceCategoryPage() {
  const { category } = useParams();
  const [searchParams] = useSearchParams();
  if (OWN_SCREEN[category]) return <Navigate to={OWN_SCREEN[category]} replace />;
  const next = new URLSearchParams(searchParams);
  if (category) next.set('category', category);
  const query = next.toString();
  return <Navigate to={query ? `/marketplace?${query}` : '/marketplace'} replace />;
}
