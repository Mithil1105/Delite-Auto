import { Hero, Finder, Categories, Interior, GpsBanner } from './sections/Story.jsx';
import { Trending, CarsByModel, Stats, Reviews, Services, Brands, Footer } from './sections/Shop.jsx';
import { BlogSection, useLandingBlog } from './sections/Blog.jsx';

// Order is deliberate (attention -> intent -> desire -> proof -> reassurance):
//  Hero (hook) -> Find your fit (capture intent) -> Categories -> Interior (wow moment) ->
//  Smart GPS offer -> Trending products -> Blog -> Shop by your car -> Stats -> Testimonials (proof right after
//  the products) -> Blog -> Services -> Brands -> Footer. The first six sections drive the 3D car.
export default function Sections() {
  const [upperPosts, lowerPosts] = useLandingBlog();
  return (
    <>
      <Hero />
      <Finder />
      <Categories />
      <Interior />
      <GpsBanner />
      <Trending />
      <BlogSection id="blog" group="blogTrending" posts={upperPosts} />
      <CarsByModel />
      <Stats />
      <Reviews />
      <BlogSection id="guides" group="blogReviews" posts={lowerPosts} />
      <Services />
      <Brands />
      <Footer />
    </>
  );
}
