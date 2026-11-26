export interface RecipeIngredient {
  name: string;
  amount: string | null;
}

export interface Recipe {
  id: string;
  user_id: string;
  video_url: string | null;
  video_id: string | null;
  name: string | null;
  start_seconds: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
  created_at: string;
}

export type NewRecipe = Omit<Recipe, "id" | "user_id" | "created_at"> & {
  user_id?: string;
};

export interface ExtractedRecipe {
  name: string;
  start: string;
  start_seconds: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
}

export interface ReadRecipesResponse {
  video_id: string;
  video_url: string;
  recipes: ExtractedRecipe[];
}
