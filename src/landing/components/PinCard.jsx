import { inr, productUrl } from '../data/live.js';
import { Icon } from './Bits.jsx';

// The compact black product card used by the hover pins (landing interior + 3D product page).
// `p`: a real catalogue product, undefined while it loads, null when the catalogue has none for this part.
export default function PinCard({ p, title }) {
  const href = p ? productUrl(p) : `/shop?q=${encodeURIComponent(title)}`;
  return (
    <article className="pin">
      <a className="pin__media" href={href} tabIndex={-1} aria-hidden="true">
        {p?.primaryImage && <img className="pa-img" src={p.primaryImage} alt="" />}
      </a>
      <div className="pin__body">
        <span className="pin__cat">{title}</span>
        <h3 className="pin__name">
          <a href={href}>{p ? p.name : p === null ? 'Search the shop' : 'Loading…'}</a>
        </h3>
        <div className="pin__buy">
          <div className="pin__price">{p && <strong>{inr(p.price)}</strong>}</div>
          <a className="pin__add" href={href} aria-label={p ? `View ${p.name}` : `Search the shop for ${title}`}>
            <Icon name="arrow" size={17} />
          </a>
        </div>
      </div>
    </article>
  );
}
