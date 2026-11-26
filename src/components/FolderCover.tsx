import Image from "next/image";
import { BowlIcon } from "@/components/BowlIcon";
import { getRecipeCardImageUrl } from "@/components/RecipeCover";
import type { Recipe } from "@/types/recipe";

interface FolderCoverProps {
  recipes: Recipe[];
}

export function FolderCover({ recipes }: FolderCoverProps) {
  if (recipes.length === 0) {
    return <div className="aspect-square w-full rounded-2xl bg-placeholder" />;
  }

  const images: { url: string; alt: string }[] = [];
  const seen = new Set<string>();

  for (const recipe of recipes) {
    const url = getRecipeCardImageUrl(recipe);
    if (url && !seen.has(url)) {
      seen.add(url);
      images.push({ url, alt: recipe.name ?? "" });
      if (images.length === 3) {
        break;
      }
    }
  }

  if (images.length === 0) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-2xl border border-line bg-tomato-light">
        <BowlIcon className="h-11 w-11 text-tomato" />
      </div>
    );
  }

  if (images.length === 1) {
    return (
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-line bg-white">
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
      <div className="flex aspect-square w-full flex-col gap-[3px] overflow-hidden rounded-2xl border border-line bg-white">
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
    <div className="flex aspect-square w-full flex-col gap-[3px] overflow-hidden rounded-2xl border border-line bg-white">
      <div className="relative min-h-0 flex-[6] overflow-hidden bg-placeholder">
        <Image
          src={images[0].url}
          alt={images[0].alt}
          fill
          unoptimized
          className="object-cover"
        />
      </div>
      <div className="flex min-h-0 flex-[4] gap-[3px]">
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
