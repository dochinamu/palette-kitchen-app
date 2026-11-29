import { findCourseTreeForRecipe, flattenCourseTree } from "@/lib/course-tree";
import type { CourseMenuSuggestion, CourseVideo, Recipe } from "@/types/recipe";

export type CoursePlaylistItem =
  | {
      kind: "saved";
      key: string;
      mealNumber: number;
      recipe: Recipe;
      sharedIngredients: string[];
    }
  | {
      kind: "suggestion";
      key: string;
      mealNumber: number;
      parent: Recipe;
      menu: CourseMenuSuggestion & { video: CourseVideo };
    };

/**
 * 한 코스를 재생목록처럼 늘어놓는다. 담아 둔 끼니가 먼저, 그다음 이어 먹기로 찾아 둔
 * 다음 끼니(아직 레시피로 읽지 않은 것)가 이어진다. 찾아 둔 다음 끼니는 누르면 읽어서 담는다.
 */
export function buildCoursePlaylist(
  recipes: Recipe[],
  rootId: string,
): CoursePlaylistItem[] {
  const root = recipes.find((recipe) => recipe.id === rootId);
  if (!root) {
    return [];
  }

  const tree = findCourseTreeForRecipe(recipes, rootId);
  const savedMeals = tree
    ? flattenCourseTree(tree)
    : [{ mealNumber: 1, recipe: root, sharedIngredients: [] as string[] }];

  const items: CoursePlaylistItem[] = savedMeals.map((meal) => ({
    kind: "saved",
    key: meal.recipe.id,
    mealNumber: meal.mealNumber,
    recipe: meal.recipe,
    sharedIngredients: meal.sharedIngredients,
  }));

  const takenVideoIds = new Set<string>();
  for (const meal of savedMeals) {
    if (meal.recipe.video_id) {
      takenVideoIds.add(meal.recipe.video_id);
    }
  }

  for (const meal of savedMeals) {
    for (const menu of meal.recipe.course_suggestions ?? []) {
      const video = menu.video;
      if (!video || takenVideoIds.has(video.video_id)) {
        continue;
      }
      takenVideoIds.add(video.video_id);
      items.push({
        kind: "suggestion",
        key: `${meal.recipe.id}:${video.video_id}`,
        mealNumber: items.length + 1,
        parent: meal.recipe,
        menu: { ...menu, video },
      });
    }
  }

  return items;
}

export function getPlaylistItemImage(item: CoursePlaylistItem): string | null {
  if (item.kind === "suggestion") {
    return item.menu.video.thumbnail_url || null;
  }
  const photo = item.recipe.photo_url?.trim();
  if (photo) {
    return photo;
  }
  return item.recipe.video_id
    ? `https://i.ytimg.com/vi/${item.recipe.video_id}/hqdefault.jpg`
    : null;
}

export function getPlaylistItemName(item: CoursePlaylistItem): string {
  return item.kind === "suggestion" ? item.menu.name : (item.recipe.name ?? "");
}
