import { BusinessRow } from '../../businesses/components/BusinessTiles.jsx';
import { OfferCard } from '../../offers/components/OfferCard.jsx';
import { EventCard } from '../../events/components/EventCard.jsx';
import { NewsCard } from '../../news/components/NewsCard.jsx';
import { ListingCard } from '../../marketplace/components/ListingCard.jsx';
import { useMarketCategories } from '../../marketplace/api.js';
import { PostCard } from '../../community/components/PostCard.jsx';

/** A classified ad as a compact card (category names come from the cached category list). */
function ListingResult({ item }) {
  const { data } = useMarketCategories();
  return <ListingCard listing={item} categories={data} />;
}

/** A search result rendered the same way as on its own list page. */
export function ResultCard({ type, item }) {
  if (type === 'business')
    return (
      <div className="border-b border-gray-100">
        <BusinessRow business={item} />
      </div>
    );
  if (type === 'offer')
    return (
      <div className="border-b border-gray-100">
        <OfferCard offer={item} />
      </div>
    );
  if (type === 'event') return <EventCard event={item} />;
  if (type === 'listing') return <ListingResult item={item} />;
  if (type === 'post') return <PostCard post={item} />;
  return <NewsCard item={item} />;
}
