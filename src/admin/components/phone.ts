// Classes for phones and tablets only (narrower than the point where the side menu is always open). Desktop never changes.

/** A table that turns into one card per row on a phone. Each cell shows its `data-label` in front; `data-phone` keeps a heading cell visible. */
export const phoneCards = [
  "max-md:block max-md:[&_tbody]:block max-md:[&_tr]:block",
  "max-md:[&_thead_tr]:flex max-md:[&_thead_tr]:gap-5 max-md:[&_thead_tr]:border-b-0 max-md:[&_th]:hidden max-md:[&_th[data-phone]]:block max-md:[&_th[data-phone]]:!px-0 max-md:[&_th[data-phone]]:!py-0 max-md:[&_thead]:block max-md:[&_thead]:px-3",
  "max-md:[&_tbody_tr]:flex max-md:[&_tbody_tr]:flex-col max-md:[&_tbody_tr]:px-3 max-md:[&_tbody_tr]:py-2.5",
  "max-md:[&_td]:flex max-md:[&_td]:w-auto max-md:[&_td]:max-w-none max-md:[&_td]:items-center max-md:[&_td]:justify-between max-md:[&_td]:gap-4 max-md:[&_td]:!px-0 max-md:[&_td]:!py-1.5 max-md:[&_td]:text-right max-md:[&_td]:[overflow-wrap:anywhere]",
  "max-md:[&_td[data-label]]:before:content-[attr(data-label)] max-md:[&_td[data-label]]:before:shrink-0 max-md:[&_td[data-label]]:before:font-sans max-md:[&_td[data-label]]:before:text-left max-md:[&_td[data-label]]:before:text-[12px] max-md:[&_td[data-label]]:before:font-normal max-md:[&_td[data-label]]:before:normal-case max-md:[&_td[data-label]]:before:text-steel-500",
  "max-md:[&_td[data-title]]:-order-1 max-md:[&_td[data-title]]:text-left max-md:[&_td[data-title]]:text-[14px] max-md:[&_td[data-title]]:font-semibold",
  "max-md:[&_td[colspan]]:block max-md:[&_td[colspan]]:!py-6 max-md:[&_td[colspan]]:text-center",
].join(" ");

/** A wide table on a tablet may scroll sideways, but the buttons in its last column stay in view. */
export const tabletActions =
  "md:max-lg:[&_td]:px-2 md:max-lg:[&_th]:px-2 md:max-lg:[&_th:last-child]:sticky md:max-lg:[&_th:last-child]:right-0 md:max-lg:[&_th:last-child]:bg-steel-50 md:max-lg:[&_tbody_td:last-child:not([colspan])]:sticky md:max-lg:[&_tbody_td:last-child:not([colspan])]:right-0 md:max-lg:[&_tbody_td:last-child:not([colspan])]:bg-white";

/** A row of filters: two even columns on a phone. Give the search box `max-sm:col-span-2`. */
export const phoneFilters = "max-sm:grid max-sm:grid-cols-2 max-sm:[&>*]:w-full max-sm:[&>*]:min-w-0";

/** An icon-only button gets a finger-sized area. */
export const phoneIcon = "max-lg:inline-grid max-lg:h-10 max-lg:w-10 max-lg:shrink-0 max-lg:place-items-center";
/** The same for a pair of up and down arrows on top of each other. */
export const phoneArrow = "max-lg:grid max-lg:h-8 max-lg:w-9 max-lg:place-items-center";

/** A small text action looks and presses like a button. */
export const phoneButton = "max-lg:inline-flex max-lg:min-h-10 max-lg:shrink-0 max-lg:items-center max-lg:justify-center max-lg:rounded-lg max-lg:border max-lg:border-line max-lg:bg-white max-lg:px-3 max-lg:no-underline";

/** Every box and list in the admin panel is at least 40 px tall on a phone. */
export const phoneFields =
  "max-lg:[&_select]:min-h-10 max-lg:[&_input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file])]:min-h-10 max-lg:[&_input[type=checkbox]]:h-[18px] max-lg:[&_input[type=checkbox]]:w-[18px] max-lg:[&_input[type=checkbox]]:shrink-0";

/** Order lines on a phone: the product on its own line, the numbers side by side below it. */
export const phoneLines = [
  "max-sm:block max-sm:[&_thead]:hidden max-sm:[&_tbody]:block max-sm:[&_tr]:grid max-sm:[&_tr]:grid-cols-3 max-sm:[&_tr]:gap-x-3 max-sm:[&_tr]:py-2",
  "max-sm:[&_td]:!py-0.5 max-sm:[&_td]:text-left max-sm:[&_td:first-child]:col-span-3 max-sm:[&_td:last-child]:text-right",
  "max-sm:[&_td[data-label]]:before:block max-sm:[&_td[data-label]]:before:font-sans max-sm:[&_td[data-label]]:before:content-[attr(data-label)] max-sm:[&_td[data-label]]:before:text-[11px] max-sm:[&_td[data-label]]:before:text-steel-500",
].join(" ");
