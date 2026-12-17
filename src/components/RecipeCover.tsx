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
          : "flex items-center justify-center bg-surface"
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
      ) : recipe.kind === "place" ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={`${iconClassName} text-point`}
          aria-hidden="true"
        >
          <path
            d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="9.5" r="2.5" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ) : (
        <BowlIcon className={`${iconClassName} text-point`} />
      )}
    </div>
  );
}
