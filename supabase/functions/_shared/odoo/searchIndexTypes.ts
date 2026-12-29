// The product list as catalog-search sends it to the browser.

export interface SearchIndexItem {
  id: number;
  slug: string;
  name: string;
  /** Product and variant SKUs. */
  skus: string[];
  /** Brand, or else the first category. */
  detail: string | null;
  price: number;
  /** Photo version for catalog-media (the product's write_date). */
  v: string;
  /** Ids of its categories: vehicle, brand and the others. */
  c: number[];
  /** Old price, only while it is on sale. */
  m?: number;
  /** How many variants, when more than one. */
  n?: number;
  /** 1 when it has a video. */
  y?: 1;
}

export interface SearchIndex {
  at: number;
  /** Category names by id. */
  names: Record<string, string>;
  items: SearchIndexItem[];
}
