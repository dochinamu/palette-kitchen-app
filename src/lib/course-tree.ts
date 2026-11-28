import type { Recipe } from "@/types/recipe";

const MAX_ROOT_TRAVERSAL_DEPTH = 10;

export interface CourseTreeNode {
  recipe: Recipe;
  depth: number;
  sharedIngredients: string[];
  children: CourseTreeNode[];
}

export interface CourseTreeData {
  root: CourseTreeNode;
  latestActivityAt: number;
  recipeIds: Set<string>;
}

export interface CourseMealItem {
  mealNumber: number;
  recipe: Recipe;
  sharedIngredients: string[];
}

function normalizeIngredientKey(name: string): string {
  return name.replace(/\s+/g, "").toLowerCase();
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) {
    return 0;
  }
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function findCourseRoot(
  recipeId: string,
  recipeById: Map<string, Recipe>,
): Recipe | null {
  let current = recipeById.get(recipeId) ?? null;
  if (!current) {
    return null;
  }

  const visited = new Set<string>([current.id]);

  for (let step = 0; step < MAX_ROOT_TRAVERSAL_DEPTH; step += 1) {
    const parentId = current.course_from;
    if (!parentId || visited.has(parentId)) {
      break;
    }

    const parent = recipeById.get(parentId);
    if (!parent) {
      break;
    }

    visited.add(parent.id);
    current = parent;
  }

  return current;
}

export function getSharedIngredientsBetween(
  parent: Recipe,
  child: Recipe,
): string[] {
  const suggestions = parent.course_suggestions ?? [];
  const childVideoId = child.video_id?.trim() || null;
  const childVideoUrl = child.video_url?.trim() || null;
  const childSourceUrl = child.source_url?.trim() || null;

  for (const menu of suggestions) {
    const video = menu.video;
    if (!video) {
      continue;
    }

    const matchesVideoId = Boolean(
      childVideoId && video.video_id && video.video_id === childVideoId,
    );
    const matchesUrl = Boolean(
      video.url &&
        (video.url === childVideoUrl || video.url === childSourceUrl),
    );

    if (matchesVideoId || matchesUrl) {
      const reused = menu.reused_ingredients
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      if (reused.length > 0) {
        return reused;
      }
    }
  }

  const parentIngredientKeys = new Set<string>();
  for (const ingredient of parent.ingredients) {
    const key = normalizeIngredientKey(ingredient.name);
    if (key) {
      parentIngredientKeys.add(key);
    }
  }

  if (parentIngredientKeys.size === 0) {
    return [];
  }

  const matched: string[] = [];
  const seenMatchedKeys = new Set<string>();

  for (const ingredient of child.ingredients) {
    const trimmed = ingredient.name.trim();
    const key = normalizeIngredientKey(trimmed);
    if (!key || seenMatchedKeys.has(key)) {
      continue;
    }
    if (parentIngredientKeys.has(key)) {
      seenMatchedKeys.add(key);
      matched.push(trimmed);
    }
  }

  return matched;
}

export function buildCourseTrees(recipes: Recipe[]): CourseTreeData[] {
  if (recipes.length === 0) {
    return [];
  }

  const recipeById = new Map<string, Recipe>();
  for (const recipe of recipes) {
    recipeById.set(recipe.id, recipe);
  }

  const childrenByParentId = new Map<string, Recipe[]>();
  for (const recipe of recipes) {
    const parentId = recipe.course_from;
    if (!parentId || parentId === recipe.id || !recipeById.has(parentId)) {
      continue;
    }
    const existing = childrenByParentId.get(parentId);
    if (existing) {
      existing.push(recipe);
    } else {
      childrenByParentId.set(parentId, [recipe]);
    }
  }

  for (const children of childrenByParentId.values()) {
    children.sort((a, b) => {
      const diff = parseTimestamp(a.created_at) - parseTimestamp(b.created_at);
      if (diff !== 0) {
        return diff;
      }
      return a.id.localeCompare(b.id);
    });
  }

  const rootIds = new Set<string>();
  for (const recipe of recipes) {
    const root = findCourseRoot(recipe.id, recipeById);
    if (!root) {
      continue;
    }
    if ((childrenByParentId.get(root.id)?.length ?? 0) > 0) {
      rootIds.add(root.id);
    }
  }

  const trees: CourseTreeData[] = [];

  for (const rootId of rootIds) {
    const rootRecipe = recipeById.get(rootId);
    if (!rootRecipe) {
      continue;
    }

    const recipeIds = new Set<string>();
    let latestActivityAt = 0;

    function buildNode(
      current: Recipe,
      parent: Recipe | null,
      depth: number,
    ): CourseTreeNode {
      recipeIds.add(current.id);
      const ts = parseTimestamp(current.created_at);
      if (ts > latestActivityAt) {
        latestActivityAt = ts;
      }

      const rawChildren = childrenByParentId.get(current.id) ?? [];
      const childNodes: CourseTreeNode[] = [];

      for (const child of rawChildren) {
        if (recipeIds.has(child.id)) {
          continue;
        }
        childNodes.push(buildNode(child, current, depth + 1));
      }

      return {
        recipe: current,
        depth,
        sharedIngredients: parent
          ? getSharedIngredientsBetween(parent, current)
          : [],
        children: childNodes,
      };
    }

    const rootNode = buildNode(rootRecipe, null, 0);
    if (rootNode.children.length > 0) {
      trees.push({
        root: rootNode,
        latestActivityAt,
        recipeIds,
      });
    }
  }

  trees.sort((a, b) => {
    const diff = b.latestActivityAt - a.latestActivityAt;
    if (diff !== 0) {
      return diff;
    }
    return a.root.recipe.id.localeCompare(b.root.recipe.id);
  });

  return trees;
}

export function findCourseTreeForRecipe(
  recipes: Recipe[],
  recipeId: string,
): CourseTreeData | null {
  const trees = buildCourseTrees(recipes);
  return trees.find((tree) => tree.recipeIds.has(recipeId)) ?? null;
}

export function flattenCourseTree(tree: CourseTreeData): CourseMealItem[] {
  const descendants: CourseTreeNode[] = [];

  function collect(node: CourseTreeNode) {
    for (const child of node.children) {
      descendants.push(child);
      collect(child);
    }
  }

  collect(tree.root);

  descendants.sort((a, b) => {
    const diff =
      parseTimestamp(a.recipe.created_at) - parseTimestamp(b.recipe.created_at);
    if (diff !== 0) {
      return diff;
    }
    return a.recipe.id.localeCompare(b.recipe.id);
  });

  return [
    {
      mealNumber: 1,
      recipe: tree.root.recipe,
      sharedIngredients: [],
    },
    ...descendants.map((node, index) => ({
      mealNumber: index + 2,
      recipe: node.recipe,
      sharedIngredients: node.sharedIngredients,
    })),
  ];
}
