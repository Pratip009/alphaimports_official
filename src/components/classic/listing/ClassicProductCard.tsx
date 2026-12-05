"use client";
/**
 * Product listing card.
 *
 *   ┌──────────────────────┐
 *   │ [GIA]           [♡]  │  soft studio "well": the photo sits on a warm
 *   │       (photo)        │  backdrop at its natural size, so small legacy
 *   │     [Quick view]     │  images stay sharp instead of being stretched
 *   ├──────────────────────┤
 *   │ ROUND · D · VS1      │  specs kicker
 *   │ Canary Diamond Lot   │  clean headline (parsed from the legacy name)
 *   │ [10 ct tw] [1.3–3 mm]│  key facts
 *   │ $1,250  $1,900  -34% │  price, MSRP, saving · price per carat for lots
 *   │ [   Add to Cart    ] │
 *   └──────────────────────┘
 *
 * Keeps every feature of the previous card: Quick View modal, wishlist,
 * buy-now (adds to cart, goes to cart), low-stock / sold-out, MSRP savings.
 */
import Link from "next/link";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import { Heart, Eye, ShieldCheck } from "lucide-react";
import { optimizedImageUrl } from "@/lib/image-url";
import { parseProductTitle } from "@/lib/productTitle";
import { useAuth } from "@/hooks/useAuth";
import { useApi } from "@/hooks/useApi";
import { cartEvents } from "@/hooks/useCart";
import { useWishlist } from "@/hooks/useWishlist";
import {
  QuickViewModal,
  buildKicker,
  buildSubtitle,
  deriveKind,
  isWatch,
  WATCH_PLACEHOLDER,
  DIAMOND_PLACEHOLDER,
  type ProductCardProps,
} from "@/components/products/ProductCard";
import "./product-card.css";

type Product = ProductCardProps["product"] & { legacySku?: string };

const firstStr = (v: unknown): string => {
  if (Array.isArray(v)) return typeof v[0] === "string" ? v[0] : "";
  return typeof v === "string" ? v : "";
};
const titleCase = (v: string) => v.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** Short, comparable facts for a stone: ["Round", "Green", "SI2"]. */
function stoneSpecs(p: Record<string, unknown>): string[] {
  const shape = firstStr(p.shapeRaw) || firstStr(p.shape);
  const color = firstStr(p.colorRaw) || firstStr(p.color);
  const clarity = firstStr(p.clarityRaw) || firstStr(p.clarity);
  return [
    shape && !/^(other|mixed|n\/a)$/i.test(shape) ? titleCase(shape) : "",
    color && !/^(other|n\/a)$/i.test(color) ? (color.length <= 3 ? color.toUpperCase() : titleCase(color)) : "",
    clarity && !/^(other|n\/a)$/i.test(clarity) ? clarity.toUpperCase() : "",
  ].filter(Boolean);
}

/** Lab names on the stone's certificate, e.g. "GIA" — empty when uncertified. */
function certLabel(p: Record<string, unknown>): string {
  const raw = Array.isArray(p.certification) ? p.certification : [p.certification];
  return raw
    .filter((c): c is string => typeof c === "string" && c.trim() !== "" && !/^(none|no|n\/a)$/i.test(c.trim()))
    .map((c) => c.toUpperCase())
    .join(" / ");
}

/** "$1,250" for whole amounts, "$12.50" otherwise. */
function money(n: number) {
  const v = Number(n || 0);
  const whole = Math.abs(v - Math.round(v)) < 0.005;
  return `$${v.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

export default function ClassicProductCard({
  product,
  productType,
  compact = false,
}: {
  product: Product;
  productType?: ProductCardProps["productType"];
  /** "New products" strip: smaller card, no facts or buttons. */
  compact?: boolean;
}) {
  const router = useRouter();
  const { user, ensureCartSession, loading: authLoading } = useAuth();
  const { apiFetch } = useApi();
  const { isInWishlist, toggle } = useWishlist();

  const watch = productType ? productType === "watch" : isWatch(product);
  const placeholder = watch ? WATCH_PLACEHOLDER : DIAMOND_PLACEHOLDER;

  // Ask for a 2x-retina size; Cloudinary never enlarges past the original (c_limit).
  const [imgSrc, setImgSrc] = useState(
    product.images?.[0] ? optimizedImageUrl(product.images[0], { width: 640 }) : "",
  );
  const altSrc = !compact && product.images?.[1] ? optimizedImageUrl(product.images[1], { width: 640 }) : "";
  const [natW, setNatW] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wishBusy, setWishBusy] = useState(false);
  const [quickView, setQuickView] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // A cached or server-rendered image can finish loading before React attaches
  // onLoad; catch that case so the photo never stays hidden.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      setNatW(img.naturalWidth);
      setLoaded(true);
    }
  }, []);

  const href = `/products/${product.slug ?? product._id}`;
  const inStock = product.stock > 0;
  const lowStock = inStock && product.stock <= 3;
  const hasMsrp = typeof product.msrp === "number" && product.msrp > product.price;
  const savingsPct = hasMsrp ? Math.round((((product.msrp as number) - product.price) / (product.msrp as number)) * 100) : 0;
  const saved = isInWishlist(product._id);

  const raw = product as unknown as Record<string, unknown>;
  const specs = watch ? [] : stoneSpecs(raw);
  const cert = watch ? "" : certLabel(raw);
  const parsed = parseProductTitle(product.name);
  const kicker: string[] = specs.length ? specs : watch && firstStr(raw.watchBrand) ? [firstStr(raw.watchBrand)] : [];
  const facts = watch
    ? []
    : [
        parsed.totalCt && `${parsed.totalCt} tw`,
        parsed.pieces,
        parsed.size,
        parsed.perStone,
      ].filter(Boolean) as string[];
  const perCarat =
    !watch && parsed.totalCtNum && parsed.totalCtNum >= 0.5 && product.price > 0
      ? product.price / parsed.totalCtNum
      : 0;

  /** Small legacy photos: show at (up to 1.2x) their real size instead of stretching. */
  const onImgLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    setNatW(e.currentTarget.naturalWidth || null);
    setLoaded(true);
  };

  const buyNow = async () => {
    if (authLoading || busy || !inStock) return;
    setBusy(true);
    try {
      // No account needed: starts a guest session if not signed in.
      await ensureCartSession();
      await apiFetch("/api/cart", { method: "POST", body: JSON.stringify({ productId: product._id, quantity: 1 }) });
      cartEvents.refresh();
      router.push("/cart");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to add to cart");
      setBusy(false);
    }
  };

  const toggleWishlist = async () => {
    if (authLoading || wishBusy) return;
    if (!user) {
      router.push("/login");
      return;
    }
    setWishBusy(true);
    try {
      await toggle(product._id);
    } finally {
      setWishBusy(false);
    }
  };

  const imgStyle = natW
    ? ({ ["--nw" as string]: `${natW}px` } as React.CSSProperties)
    : undefined;

  return (
    <article
      className={`lux${compact ? " lux-compact" : ""}${inStock ? "" : " is-out"}${altSrc ? " has-alt" : ""}`}
    >
      <div className="lux-media">
        <Link href={href} className="lux-well" prefetch={false} tabIndex={-1} aria-hidden="true">
          <span className={`lux-frame${loaded ? " is-loaded" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              className={`lux-img${natW ? " is-sized" : ""}`}
              src={imgSrc || placeholder}
              alt=""
              loading="lazy"
              decoding="async"
              style={imgStyle}
              onLoad={onImgLoad}
              onError={() => {
                setImgSrc(placeholder);
                setNatW(null);
                setLoaded(true);
              }}
            />
            {altSrc && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="lux-img lux-img-alt" src={altSrc} alt="" loading="lazy" decoding="async" />
            )}
          </span>
        </Link>

        <div className="lux-badges">
          {cert && !compact && (
            <span className="lux-badge lux-badge-cert">
              <ShieldCheck size={12} strokeWidth={2.2} aria-hidden="true" /> {cert}
            </span>
          )}
          {hasMsrp && savingsPct >= 5 && <span className="lux-badge lux-badge-sale">−{savingsPct}%</span>}
          {!inStock && <span className="lux-badge lux-badge-out">Sold out</span>}
        </div>

        {!compact && (
          <>
            <button
              type="button"
              className={`lux-wish${saved ? " is-saved" : ""}`}
              onClick={toggleWishlist}
              disabled={wishBusy}
              aria-pressed={saved}
              aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            >
              <Heart size={16} strokeWidth={1.8} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
            </button>
            <button type="button" className="lux-qv" onClick={() => setQuickView(true)}>
              <Eye size={15} strokeWidth={1.8} aria-hidden="true" /> Quick view
            </button>
          </>
        )}
      </div>

      <div className="lux-body">
        {kicker.length > 0 && (
          <div className="lux-kicker">
            {kicker.map((k, i) => (
              <span key={i}>{k}</span>
            ))}
          </div>
        )}

        <h3 className="lux-title">
          <Link href={href} prefetch={false} title={product.name}>
            {parsed.title}
            {/* Full legacy name stays available to screen readers and search. */}
            {parsed.title !== product.name && <span className="lux-sr"> — {product.name}</span>}
          </Link>
        </h3>

        {!compact && facts.length > 0 && (
          <ul className="lux-facts" aria-label="Key details">
            {facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}

        <div className="lux-foot">
          <div className="lux-price">
            <span className={`lux-now${hasMsrp ? " is-sale" : ""}`}>{money(product.price)}</span>
            {hasMsrp && (
              <s className="lux-was" aria-label={`Regular price ${money(product.msrp as number)}`}>
                {money(product.msrp as number)}
              </s>
            )}
          </div>
          {!compact && (
            // Always rendered (even empty) so prices and buttons line up across a row.
            <div className="lux-meta">
              {perCarat > 0 && <span>{money(Math.round(perCarat * 100) / 100)} / ct</span>}
              {lowStock ? (
                <span className="lux-low">Only {product.stock} left</span>
              ) : (
                product.legacySku && <span>Item {product.legacySku}</span>
              )}
            </div>
          )}

          {!compact && (
            <>
              <button type="button" className="lux-buy" onClick={buyNow} disabled={!inStock || busy}>
                {busy ? "Adding…" : inStock ? "Add to Cart" : "Sold Out"}
              </button>
            </>
          )}
        </div>
      </div>

      {quickView && (
        <QuickViewModal
          product={product}
          watch={watch}
          kind={deriveKind(product, watch)}
          kicker={buildKicker(product, watch)}
          subtitle={buildSubtitle(product, watch)}
          placeholder={placeholder}
          hasMsrpSavings={hasMsrp}
          savingsPct={savingsPct}
          isAvailable={inStock}
          onClose={() => setQuickView(false)}
        />
      )}
    </article>
  );
}