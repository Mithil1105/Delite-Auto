// The default dealer cover: the main website's hero picture as a slim banner.
import { useState, type CSSProperties } from "react";
import { useHomepageCms } from "../hooks/useHomepageCms";
import { brandingImageUrl } from "./lib/media";
import { Loader } from "../components/ui/Loader";

const ART_SRC = "/images/hero/delitefied-suv-golden-hour-cropped.webp";
const ART_SIZE = { w: 1372, h: 741 };

/** The band of the picture the banner shows, as fractions of its height: headline down to the tagline. */
const ART_BAND = { top: 0.07, height: 0.79 };
const UPLOAD_BAND = { top: 0.16, height: 0.73 };

const MAX_HEIGHT_PX = 240;
/** Share of each side edge that is stretched outwards to fill a banner wider than the picture. */
const EDGE = 0.12;

/** What the website's hero shows now: the picture uploaded under Website → Hero banner, else the built-in art. */
export function useWebsiteHero() {
  const cms = useHomepageCms();
  const hero = cms.bySectionKey.get("hero")?.content as { imageStoragePath?: string } | undefined;
  const uploaded = brandingImageUrl(hero?.imageStoragePath);
  // Don't briefly show the built-in banner while the published CMS image is still loading.
  return { src: uploaded ?? (cms.loading ? null : ART_SRC), custom: !!uploaded, loading: cms.loading };
}

export function WebsiteCover({ src, custom }: { src: string | null; custom: boolean }) {
  const [loaded, setLoaded] = useState<{ src: string; w: number; h: number } | null>(null);
  if (!src) {
    return <div className="[container-type:inline-size]"><div className="grid w-full place-items-center bg-steel-50" style={{ height: "min(240px, 57.7cqw)" }}><Loader label="Loading banner…" className="py-0" /></div></div>;
  }
  const size = custom && loaded?.src === src ? loaded : ART_SIZE;
  const band = custom ? UPLOAD_BAND : ART_BAND;
  const ratio = size.w / size.h;

  // --h is the banner's height: 240px, or less on a narrow screen so the picture's full width still fits.
  const frame = { "--h": `min(${MAX_HEIGHT_PX}px, ${(100 * band.height) / ratio}cqw)`, height: "var(--h)" } as CSSProperties;
  const picture: CSSProperties = { height: `calc(var(--h) / ${band.height})`, top: `calc(var(--h) * ${-band.top / band.height})` };
  const width = `calc(var(--h) * ${ratio / band.height})`;
  const side = `calc(50% - var(--h) * ${ratio / band.height / 2} + 1px)`;

  return (
    <div className="[container-type:inline-size]">
      <div className="relative overflow-hidden bg-steel-100" style={frame}>
        {/* Sky, hills and water carried out to both ends: each is the picture's own edge, mirrored so it joins up. */}
        {(["left", "right"] as const).map((edge) => (
          <div key={edge} aria-hidden className="absolute inset-y-0 overflow-hidden -scale-x-100" style={{ [edge]: 0, width: side }}>
            <img src={src} alt="" className="absolute max-w-none" style={{ ...picture, width: `${100 / EDGE}%`, [edge]: 0 }} />
          </div>
        ))}
        <img
          src={src}
          alt="Whatever your ride needs, Delitefy it."
          className="absolute left-1/2 -translate-x-1/2 max-w-none"
          style={{ ...picture, width }}
          onLoad={(e) => setLoaded({ src, w: e.currentTarget.naturalWidth || ART_SIZE.w, h: e.currentTarget.naturalHeight || ART_SIZE.h })}
        />
      </div>
    </div>
  );
}
