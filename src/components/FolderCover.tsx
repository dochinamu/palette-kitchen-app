import Image from "next/image";
import { BowlIcon } from "@/components/BowlIcon";
import { getRecipeCardImageUrl } from "@/components/RecipeCover";
import type { Recipe } from "@/types/recipe";

interface FolderCoverProps {
  recipes?: Recipe[];
  /** 레시피가 아닌 사진(코스에서 찾아 둔 다음 끼니 썸네일 등)을 같이 쓸 때 */
  imageUrls?: { url: string; alt: string }[];
  aspectClassName?: string;
}

export function FolderCover({
  recipes = [],
  imageUrls,
  aspectClassName = "aspect-square",
}: FolderCoverProps) {
  if (recipes.length === 0 && (!imageUrls || imageUrls.length === 0)) {
    return <div className={`${aspectClassName} w-full rounded-2xl bg-placeholder`} />;
  }

  const images: { url: string; alt: string }[] = [];
  const seen = new Set<string>();

  const sources = imageUrls
    ? imageUrls
    : recipes.map((recipe) => ({
        url: getRecipeCardImageUrl(recipe),
        alt: recipe.name ?? "",
      }));

  for (const source of sources) {
    const url = source.url;
    if (url && !seen.has(url)) {
      seen.add(url);
      images.push({ url, alt: source.alt });
      if (images.length === 3) {
        break;
      }
    }
  }

  if (images.length === 0) {
    return (
      <div className={`flex ${aspectClassName} w-full items-center justify-center rounded-2xl border border-line bg-point-light`}>
        <BowlIcon className="h-11 w-11 text-point" />
      </div>
    );
  }

  if (images.length === 1) {
    return (
      <div className={`relative ${aspectClassName} w-full overflow-hidden rounded-2xl border border-line bg-background`}>
        <Image
          src={images[0].url}
          alt={images[0].alt}
          fill
          unoptimized
          className="object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      </div>
    );
  }

  if (images.length === 2) {
    return (
      <div className={`flex ${aspectClassName} w-full flex-col gap-[3px] overflow-hidden rounded-2xl border border-line bg-background`}>
        <div className="relative min-h-0 flex-1 overflow-hidden bg-placeholder">
          <Image
            src={images[0].url}
            alt={images[0].alt}
            fill
            unoptimized
            className="object-cover"
          />
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden bg-placeholder">
          <Image
            src={images[1].url}
            alt={images[1].alt}
            fill
            unoptimized
            className="object-cover"
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`flex ${aspectClassName} w-full flex-col gap-[3px] overflow-hidden rounded-2xl border border-line bg-background`}>
      <div className="relative min-h-0 flex-1 overflow-hidden bg-placeholder">
        <Image
          src={images[0].url}
          alt={images[0].alt}
          fill
          unoptimized
          className="object-cover"
        />
      </div>
      <div className="flex min-h-0 flex-1 gap-[3px]">
        <div className="relative min-w-0 flex-1 overflow-hidden bg-placeholder">
          <Image
            src={images[1].url}
            alt={images[1].alt}
            fill
            unoptimized
            className="object-cover"
          />
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden bg-placeholder">
          <Image
            src={images[2].url}
            alt={images[2].alt}
            fill
            unoptimized
            className="object-cover"
          />
        </div>
      </div>
    </div>
  );
}
