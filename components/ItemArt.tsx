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

export function ItemArt({ category, photo, priority, full }: {
  category: string; photo?: string; priority?: boolean; full?: boolean;
}) {
  const src = full ? photo || STUDIO_PHOTOS[category] : artSrc(category, photo);

  return (
    <div className="w-full h-full relative overflow-hidden bg-[#071318]">
      {src ? <Image unoptimized width={640} height={800}
        src={src}
        alt={category}
        className="w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.06]"
        loading={priority || full ? "eager" : "lazy"}
        fetchPriority={priority || full ? "high" : "auto"}
        decoding="async"
      /> : <span className="no-photo">No photo</span>}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, transparent 48%, rgba(4, 11, 14, 0.42) 100%)",
        }}
      />
    </div>
  );
}
