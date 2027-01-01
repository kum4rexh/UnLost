"use client";

import Image from "next/image";
const STUDIO_PHOTOS: Record<string, string> = {
  calculator: "/items/calculator.jpg",
  earbuds: "/items/earbuds.jpg",
  keys: "/items/keys.jpg",
  charger: "/items/charger.jpg",
  id: "/items/idcard.jpg",
};

/** Their own photo, or the studio picture for that kind of item. */
export const artSrc = (category: string, photo?: string) => photo || STUDIO_PHOTOS[category]?.replace(".jpg", ".webp") || "";

export function ItemArt({ category, photo, title, priority, full }: {
  category: string; title?: string; photo?: string; priority?: boolean; full?: boolean;
}) {
  const isStudio = !photo;
  // Always use the smaller, already-cached .webp studio art so Case Sheet paints in 0ms.
  const src = artSrc(category, photo);

  return (
    <div className={`item-art w-full h-full relative overflow-hidden ${isStudio ? "is-studio" : ""}`}>
      {src ? <Image unoptimized width={640} height={800}
        src={src}
        alt={title || category}
        className="item-art-img w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.06]"
        loading={priority || full ? "eager" : "lazy"}
        fetchPriority={priority || full ? "high" : "auto"}
        decoding="async"
      /> : <span className="no-photo">No photo</span>}
      {isStudio && <div className="item-art-tint" aria-hidden="true" />}
      <div className="item-art-vignette" aria-hidden="true" />
    </div>
  );
}
