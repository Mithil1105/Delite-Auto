// The two blog sections: below Trending products and below the testimonials. Which category each one shows is
// chosen under Admin → Website → Landing Page; the articles themselves are written under Website → Blog.
import { useContent } from '../content.jsx';
import { useBlogPosts } from '../../hooks/useBlogPosts';
import { pickBody, pickText, readingMinutes } from '../../lib/blog';
import { pickBlogSections } from '../../lib/landingBlog';
import { Icon } from '../components/Bits.jsx';
import { MoreLink, SwipeRow, useSwipe } from './Shop.jsx';

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** The articles for the two sections, from one request. */
export function useLandingBlog() {
  const upper = useContent('blogTrending');
  const lower = useContent('blogReviews');
  const posts = useBlogPosts();
  return pickBlogSections(posts ?? [], upper, lower);
}

function ArticleCard({ post }) {
  const excerpt = pickText(post.excerpt, 'en');
  return (
    <a className="bcard" href={`/blog/${post.slug}`}>
      <div className="bcard__media">
        {post.coverImage
          ? <img src={post.coverImage} alt={post.coverAlt || ''} loading="lazy" decoding="async" />
          : <div className="bcard__noimg" aria-hidden="true">{post.category}</div>}
      </div>
      <div className="bcard__body">
        <div className="bcard__meta">
          <b>{post.category}</b>
          <span>{day(post.publishedAt)}</span>
        </div>
        <h3 className="bcard__title">{pickText(post.title, 'en')}</h3>
        {excerpt && <p className="bcard__text">{excerpt}</p>}
        <div className="bcard__read">
          Read article · {readingMinutes(pickBody(post.body, 'en'))} min <Icon name="arrow" size={16} />
        </div>
      </div>
    </a>
  );
}

// One, two or three articles always fill the row (shop.css, .bgrid[data-count]). Phones and upright tablets:
// a swipe row. Nothing at all is drawn while there is no article to show.
export function BlogSection({ id, group, posts }) {
  const c = useContent(group);
  const swipe = useSwipe();
  if (posts.length === 0) return null;
  const cards = posts.map((p) => <ArticleCard key={p.id} post={p} />);
  return (
    <section id={id} className="sec sec--light sec--shop sec--blog">
      <div className="wrap">
        <header className={`shead${swipe ? ' shead--more' : ''}`}>
          <div className="shead__main">
            <div className="shead__top">
              <span className="tag reveal">{c.tag}</span>
              {swipe && <MoreLink href="/blog" label={c.buttonLabel} />}
            </div>
            <h2 className="h2 reveal">{c.title}</h2>
          </div>
          {!swipe && <a className="btn btn--text reveal" href="/blog">{c.buttonLabel} <Icon name="arrow" size={18} /></a>}
        </header>
        {swipe && posts.length > 1 ? (
          <SwipeRow count={posts.length} label="Blog articles" noun="article">{cards}</SwipeRow>
        ) : (
          <div className="bgrid reveal" data-count={posts.length}>{cards}</div>
        )}
      </div>
    </section>
  );
}
