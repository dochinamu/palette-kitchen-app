import Image from "next/image";
import { BowlIcon } from "@/components/BowlIcon";
import type { Recipe } from "@/types/recipe";

export function getRecipeCardImageUrl(recipe: Recipe): string | null {
  const photoUrl = recipe.photo_url?.trim();
  if (photoUrl) {
    return photoUrl;
  }

  if (recipe.video_id) {
    return `https://i.ytimg.com/vi/${recipe.video_id}/hqdefault.jpg`;
  }

  return null;
}

interface RecipeCoverProps {
  recipe: Recipe | null | undefined;
  aspectClassName?: string;
  roundedClassName?: string;
  iconClassName?: string;
}

export function RecipeCover({
  recipe,
  aspectClassName = "aspect-square",
  roundedClassName = "rounded-2xl",
  iconClassName = "h-11 w-11",
}: RecipeCoverProps) {
  if (!recipe) {
    return (
      <div
        className={`${aspectClassName} w-full ${roundedClassName} bg-placeholder`}
      />
    );
  }

  const imageUrl = getRecipeCardImageUrl(recipe);

  return (
    <div
      className={`relative ${aspectClassName} w-full overflow-hidden ${roundedClassName} border border-line ${
        imageUrl
          ? "bg-placeholder"
          : "flex items-center justify-center bg-tomato-light"
      }`}
    >
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt={recipe.name ?? ""}
          fill
          unoptimized
          className="object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      ) : (
        <BowlIcon className={`${iconClassName} text-tomato`} />
      )}
    </div>
  );
}
