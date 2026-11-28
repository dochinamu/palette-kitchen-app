import Image from "next/image";
import Link from "next/link";
import { BowlIcon } from "@/components/BowlIcon";
import { getRecipeCardImageUrl } from "@/components/RecipeCover";
import { flattenCourseTree, type CourseTreeData } from "@/lib/course-tree";

interface CourseSequenceProps {
  tree: CourseTreeData;
  currentRecipeId?: string | null;
}

export function CourseSequence({
  tree,
  currentRecipeId = null,
}: CourseSequenceProps) {
  const meals = flattenCourseTree(tree);

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-background">
      {meals.map((meal) => {
        const isCurrent = Boolean(
          currentRecipeId && meal.recipe.id === currentRecipeId,
        );
        const imageUrl = getRecipeCardImageUrl(meal.recipe);
        const sharedText =
          meal.mealNumber > 1 && meal.sharedIngredients.length > 0
            ? meal.sharedIngredients.join(", ")
            : "";

        return (
          <li key={meal.recipe.id}>
            <Link
              href={`/recipe/${meal.recipe.id}`}
              className={`flex items-center gap-3 px-3 py-2.5 ${
                isCurrent ? "bg-tomato-light" : "bg-background"
              }`}
            >
              <span
                className={`w-7 shrink-0 text-xs font-semibold ${
                  isCurrent ? "text-tomato" : "text-muted"
                }`}
              >
                {meal.mealNumber}끼
              </span>

              <div
                className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-lg ${
                  imageUrl
                    ? "bg-placeholder"
                    : "flex items-center justify-center bg-tomato-light"
                }`}
              >
                {imageUrl ? (
                  <Image
                    src={imageUrl}
                    alt={meal.recipe.name ?? ""}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                ) : (
                  <BowlIcon className="h-5 w-5 text-tomato" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold leading-snug text-foreground">
                  {meal.recipe.name}
                </p>
                {sharedText && (
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {sharedText}
                  </p>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
